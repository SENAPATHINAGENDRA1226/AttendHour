import { indexedDB } from "fake-indexeddb";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it } from "vitest";
import { api } from "../api/client";
import { captureOperatorId } from "../api/operator";
import { getOutboxItems, removeOutboxItem, saveToOutbox, syncOutbox, OutboxPayload } from "../api/outbox";

const payload = (): OutboxPayload => ({
  section_id: 1, subject_id: 2, date: "2026-12-12", period_numbers: [1, 2], status: "held",
  marks: [{ student_id: 10, status: "present" }], per_period_overrides: {},
  operator_faculty_id: captureOperatorId(),
});

beforeEach(async () => {
  window.indexedDB = indexedDB;
  for (const item of await getOutboxItems()) await removeOutboxItem(item.id);
  localStorage.clear();
  localStorage.setItem("attendance_auth", JSON.stringify({ token: "shared-token", role: "shared_faculty" }));
  localStorage.setItem("operator_faculty_id", "11"); // Anjali
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

describe("offline operator capture and replay", () => {
  it("replays Anjali's captured operator through the interceptor after Ravi is selected", async () => {
    const captured = payload();
    await saveToOutbox(captured);
    captured.operator_faculty_id = 22;
    localStorage.setItem("operator_faculty_id", "22"); // Ravi
    let sent = false;
    api.defaults.adapter = async config => {
      sent = true;
      expect(config.headers.get("X-Operator-Faculty-Id")).toBe("11");
      expect(config.headers.get("Authorization")).toBe("Bearer shared-token");
      expect(JSON.parse(config.data).operator_faculty_id).toBe(11);
      expect(JSON.parse(config.data).client_submission_id).toEqual(expect.any(String));
      return { data: [], status: 200, statusText: "OK", headers: {}, config };
    };
    expect(await syncOutbox()).toEqual({ synced: 1, conflicts: 0, remaining: 0 });
    expect(sent).toBe(true);
  });

  it("retains a deactivated original operator's submission with a clear conflict", async () => {
    const item = await saveToOutbox(payload());
    localStorage.setItem("operator_faculty_id", "22");
    api.defaults.adapter = async config => {
      expect(config.headers.get("X-Operator-Faculty-Id")).toBe("11");
      throw new AxiosError("inactive", "ERR_BAD_REQUEST", config, undefined, {
        data: { detail: "Operator faculty not found or inactive" }, status: 400,
        statusText: "Bad Request", config, headers: new AxiosHeaders(),
      });
    };
    expect(await syncOutbox()).toEqual({ synced: 0, conflicts: 1, remaining: 1 });
    expect((await getOutboxItems())[0]).toMatchObject({ id: item.id, status: "conflict", conflictDetails: "Operator faculty not found or inactive", payload: { operator_faculty_id: 11 } });
  });

  it("keeps legacy items without an original operator and never assigns Ravi", async () => {
    await saveToOutbox({ ...payload(), operator_faculty_id: undefined });
    localStorage.setItem("operator_faculty_id", "22");
    let sent = false;
    api.defaults.adapter = async () => { sent = true; throw new Error("must not send"); };
    expect(await syncOutbox()).toEqual({ synced: 0, conflicts: 1, remaining: 1 });
    expect(sent).toBe(false);
    expect((await getOutboxItems())[0].conflictDetails).toContain("Original faculty member is missing");
  });

  it("respects explicitly supplied case-insensitive replay headers", async () => {
    localStorage.setItem("operator_faculty_id", "22");
    api.defaults.adapter = async config => {
      expect(config.headers.get("X-Operator-Faculty-Id")).toBe("11");
      return { data: [], status: 200, statusText: "OK", headers: {}, config };
    };
    await api.post("/faculty/attendance/post", {}, { headers: { "x-operator-faculty-id": "11" } });
  });

  it("captures authenticated identity for individual logins even with a stale selection", () => {
    localStorage.setItem("attendance_auth", JSON.stringify({ role: "faculty", token: `header.${btoa(JSON.stringify({ sub: "33" }))}.signature` }));
    expect(captureOperatorId()).toBe(33);
  });
});
