import { api } from "./client";
import { MarkStatus, SessionStatus } from "../types";

export interface OutboxPayload {
  section_id: number;
  subject_id: number;
  date: string;
  period_numbers: number[];
  status: SessionStatus;
  remarks?: string | null;
  marks: { student_id: number; status: MarkStatus }[];
  per_period_overrides: Record<number, { student_id: number; status: MarkStatus }[]>;
  section_name?: string;
  subject_name?: string;
  operator_faculty_id?: number;
  captured_at?: string;
  client_submission_id?: string;
}

export interface OutboxItem {
  id: string;
  timestamp: number;
  payload: OutboxPayload;
  status: "pending" | "conflict";
  conflictDetails?: string;
}

const DB_NAME = "attendhour_offline_db";
const STORE_NAME = "attendance_outbox";
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not supported in this browser environment."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("timestamp", "timestamp", { unique: false });
        store.createIndex("status", "status", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function notifyOutboxChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("outbox-changed"));
  }
}

export async function saveToOutbox(payload: OutboxPayload): Promise<OutboxItem> {
  const db = await openDB();
  const id = `outbox_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  payload = structuredClone(payload);

  if (!payload.captured_at) {
    payload.captured_at = new Date().toISOString();
  }
  if (!payload.client_submission_id) {
    payload.client_submission_id = id;
  }

  const item: OutboxItem = {
    id,
    timestamp: Date.now(),
    payload,
    status: "pending",
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(item);
    tx.oncomplete = () => {
      notifyOutboxChanged();
      resolve(item);
    };
    req.onerror = () => reject(req.error);
    tx.onabort = () => reject(tx.error || new Error("Offline save was aborted"));
  });
}

export async function getOutboxItems(): Promise<OutboxItem[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items: OutboxItem[] = req.result || [];
        items.sort((a, b) => a.timestamp - b.timestamp);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removeOutboxItem(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => {
      notifyOutboxChanged();
      resolve();
    };
    req.onerror = () => reject(req.error);
  });
}

export async function removeOutboxForSession(
  sectionId: number,
  date: string,
  periodNumbers: number[]
): Promise<void> {
  const items = await getOutboxItems();
  const matching = items.filter(
    (item) =>
      item.payload.section_id === sectionId &&
      item.payload.date === date &&
      item.payload.period_numbers.some((p) => periodNumbers.includes(p))
  );

  for (const item of matching) {
    await removeOutboxItem(item.id);
  }
}

export async function updateOutboxItemStatus(
  id: string,
  status: "pending" | "conflict",
  conflictDetails?: string
): Promise<void> {
  const db = await openDB();
  const items = await getOutboxItems();
  const target = items.find((i) => i.id === id);
  if (!target) return;

  target.status = status;
  if (conflictDetails !== undefined) {
    target.conflictDetails = conflictDetails;
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(target);
    req.onsuccess = () => {
      notifyOutboxChanged();
      resolve();
    };
    req.onerror = () => reject(req.error);
  });
}

let isSyncing = false;

export async function syncOutbox(): Promise<{ synced: number; conflicts: number; remaining: number }> {
  if (isSyncing || typeof navigator === "undefined" || !navigator.onLine) {
    return { synced: 0, conflicts: 0, remaining: (await getOutboxItems()).length };
  }

  isSyncing = true;
  let synced = 0;
  let conflicts = 0;

  try {
    const items = await getOutboxItems();
    for (const item of items) {
      if (item.status === "conflict") {
        conflicts++;
        continue;
      }

      if (!item.payload.operator_faculty_id) {
        await updateOutboxItemStatus(item.id, "conflict", "Original faculty member is missing from this older offline item. Attendance is retained; contact an admin to recover it. It cannot be assigned automatically.");
        conflicts++;
        continue;
      }

      // Replay request
      try {
        const replayHeaders: Record<string, string> = {};
        if (item.payload.operator_faculty_id) {
          replayHeaders["X-Operator-Faculty-Id"] = String(item.payload.operator_faculty_id);
        }

        await api.post(
          "/faculty/attendance/post",
          {
            section_id: item.payload.section_id,
            subject_id: item.payload.subject_id,
            date: item.payload.date,
            period_numbers: item.payload.period_numbers,
            status: item.payload.status,
            marks: item.payload.marks || [],
            remarks: item.payload.remarks || null,
            per_period_overrides: item.payload.per_period_overrides || {},
            source: "offline_sync",
            operator_faculty_id: item.payload.operator_faculty_id,
            captured_at: item.payload.captured_at,
            client_submission_id: item.payload.client_submission_id,
          },
          { headers: replayHeaders }
        );

        await removeOutboxItem(item.id);
        synced++;
      } catch (err: any) {
        if (!err?.response) {
          // Network failure: stop replay
          break;
        } else if (err?.response?.status === 409 || err?.response?.status === 400 || err?.response?.status === 403) {
          await updateOutboxItemStatus(
            item.id,
            "conflict",
            err?.response?.data?.detail || "Server rejected offline submission due to conflict."
          );
          conflicts++;
        }
      }
    }

    const remainingItems = await getOutboxItems();
    if (synced > 0 && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("outbox-synced", {
          detail: { synced, conflicts, remaining: remainingItems.length },
        })
      );
    }
    return { synced, conflicts, remaining: remainingItems.length };
  } finally {
    isSyncing = false;
  }
}

export function initOutboxSync() {
  if (typeof window === "undefined") return;

  const handleConnectivityChange = () => {
    if (navigator.onLine) {
      syncOutbox();
    }
  };

  window.addEventListener("online", handleConnectivityChange);
  window.addEventListener("focus", handleConnectivityChange);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      handleConnectivityChange();
    }
  });

  if (navigator.onLine) {
    syncOutbox();
  }
}
