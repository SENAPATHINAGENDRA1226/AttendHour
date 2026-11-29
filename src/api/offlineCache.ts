import { api } from "./client";
import { Faculty, RecentSessionSummary, Student, TodayClass } from "../types";

const CACHE_DB_NAME = "attendhour_cache_db";
const CACHE_DB_VERSION = 1;

const STORES = {
  rosters: "rosters",
  todayClasses: "today_classes",
  scheduledPeriods: "scheduled_periods",
  facultyOptions: "faculty_options",
  facultyProfile: "faculty_profile",
} as const;

type StoreName = (typeof STORES)[keyof typeof STORES];

function openCacheDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not supported in this environment."));
      return;
    }
    const request = indexedDB.open(CACHE_DB_NAME, CACHE_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of Object.values(STORES)) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: "key" });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function putCache<T>(storeName: StoreName, key: string, data: T): Promise<void> {
  try {
    const db = await openCacheDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      const req = store.put({ key, data, updatedAt: Date.now() });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Non-fatal: cache writes should never break primary UI flows
  }
}

async function getCache<T>(storeName: StoreName, key: string): Promise<T | null> {
  try {
    const db = await openCacheDB();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ? (req.result.data as T) : null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

function getOperatorScopeKey(): string {
  if (typeof localStorage === "undefined") return "self";
  const opId = localStorage.getItem("operator_faculty_id");
  if (opId) return `op_${opId}`;
  try {
    const raw = localStorage.getItem("attendance_auth");
    if (raw) {
      const auth = JSON.parse(raw);
      if (auth?.username) return `user_${auth.username}`;
    }
  } catch {
    // ignore
  }
  return "self";
}

export async function cacheRoster(sectionId: number, students: Student[]): Promise<void> {
  await putCache(STORES.rosters, String(sectionId), students);
}

export async function getCachedRoster(sectionId: number): Promise<Student[] | null> {
  return getCache<Student[]>(STORES.rosters, String(sectionId));
}

export async function cacheTodayClasses(date: string, classes: TodayClass[]): Promise<void> {
  const scope = getOperatorScopeKey();
  await putCache(STORES.todayClasses, `${scope}_${date}`, classes);
}

export async function getCachedTodayClasses(date: string): Promise<TodayClass[] | null> {
  const scope = getOperatorScopeKey();
  return getCache<TodayClass[]>(STORES.todayClasses, `${scope}_${date}`);
}

export interface ScheduledPeriodsCache {
  scheduled_periods: number[];
  periods_posted: number[];
}

export async function cacheScheduledPeriods(
  sectionId: number,
  subjectId: number,
  date: string,
  data: ScheduledPeriodsCache
): Promise<void> {
  await putCache(STORES.scheduledPeriods, `${sectionId}_${subjectId}_${date}`, data);
}

export async function getCachedScheduledPeriods(
  sectionId: number,
  subjectId: number,
  date: string
): Promise<ScheduledPeriodsCache | null> {
  return getCache<ScheduledPeriodsCache>(STORES.scheduledPeriods, `${sectionId}_${subjectId}_${date}`);
}

export async function cacheFacultyOptions(faculty: Faculty[]): Promise<void> {
  await putCache(STORES.facultyOptions, "all", faculty);
}

export async function getCachedFacultyOptions(): Promise<Faculty[] | null> {
  return getCache<Faculty[]>(STORES.facultyOptions, "all");
}

export async function cacheFacultyProfile(recentSessions: RecentSessionSummary[]): Promise<void> {
  const scope = getOperatorScopeKey();
  await putCache(STORES.facultyProfile, scope, recentSessions);
}

export async function getCachedFacultyProfile(): Promise<RecentSessionSummary[] | null> {
  const scope = getOperatorScopeKey();
  return getCache<RecentSessionSummary[]>(STORES.facultyProfile, scope);
}

/**
 * Silently pre-fetches and caches student rosters for the given section IDs
 * so they are available immediately if the user goes offline.
 */
export async function prefetchSectionRosters(sectionIds: number[]): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  const uniqueIds = Array.from(new Set(sectionIds.filter((id) => Number.isFinite(id) && id > 0)));
  await Promise.allSettled(
    uniqueIds.map(async (sectionId) => {
      const res = await api.get<Student[]>(`/faculty/sections/${sectionId}/students`);
      if (Array.isArray(res.data)) {
        await cacheRoster(sectionId, res.data);
      }
    })
  );
}
