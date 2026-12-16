import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import MarkAttendance from "../pages/faculty/MarkAttendance";
import { AuthProvider } from "../context/AuthContext";
import { api } from "../api/client";

vi.mock("../api/client", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock("../api/outbox", () => ({
  getOutboxItems: vi.fn().mockResolvedValue([]),
  saveToOutbox: vi.fn(),
  removeOutboxForSession: vi.fn(),
}));

describe("MarkAttendance Component — Same vs Split Mode State Logic", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("preserves each saved period's marks when faculty reopens and resaves attendance", async () => {
    vi.mocked(api.get).mockImplementation(async (url, config) => {
      if (url.includes("/students")) {
        return { data: [{ id: 101, roll_no: "A01", name: "Alice Smith", order_no: 1 }] };
      }
      if (url === "/faculty/scheduled-periods") {
        return { data: { scheduled_periods: [1, 2], periods_posted: [1, 2] } };
      }
      if (url === "/faculty/attendance/session") {
        const params = config?.params as { period_number?: number } | undefined;
        const status = params?.period_number === 1 ? "present" : "absent";
        return { data: { subject_id: 2, status: "held", remarks: "Original", records: [{ student_id: 101, status }] } };
      }
      return { data: null };
    });
    vi.mocked(api.post).mockResolvedValueOnce({ data: [] });
    render(<AuthProvider><MemoryRouter initialEntries={[
      "/faculty/mark?section_id=1&subject_id=2&date=2026-08-10&periods=1,2",
    ]}><MarkAttendance /></MemoryRouter></AuthProvider>);

    await screen.findByText(/loaded from database/i);
    fireEvent.click(screen.getByRole("button", { name: /submit attendance/i }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(
      "/faculty/attendance/post",
      expect.objectContaining({
        remarks: "Original",
        per_period_overrides: {
          1: [{ student_id: 101, status: "present" }],
          2: [{ student_id: 101, status: "absent" }],
        },
      }),
      expect.anything(),
    ));
  });

  it("requires separate edits when saved session statuses differ", async () => {
    vi.mocked(api.get).mockImplementation(async (url, config) => {
      if (url.includes("/students")) {
        return { data: [{ id: 101, roll_no: "A01", name: "Alice Smith", order_no: 1 }] };
      }
      if (url === "/faculty/scheduled-periods") {
        return { data: { scheduled_periods: [1, 2], periods_posted: [1, 2] } };
      }
      if (url === "/faculty/attendance/session") {
        const params = config?.params as { period_number?: number } | undefined;
        const status = params?.period_number === 1 ? "held" : "holiday";
        return { data: { subject_id: 2, status, records: [] } };
      }
      return { data: null };
    });
    render(<AuthProvider><MemoryRouter initialEntries={[
      "/faculty/mark?section_id=1&subject_id=2&date=2026-08-10&periods=1,2",
    ]}><MarkAttendance /></MemoryRouter></AuthProvider>);

    expect(await screen.findByText(/different saved statuses or remarks/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /submit attendance/i })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /period 1/i }));
    expect(screen.getByText(/College Holiday/)).toHaveClass("active");
    expect(screen.getByRole("button", { name: /submit attendance/i })).toBeEnabled();
  });

  it("handles same vs split mode toggle cleanly for a two-period session", async () => {
    const mockStudents = [
      { id: 101, roll_no: "23CS01", name: "Alice Smith", order_no: 1 },
    ];

    (api.get as any).mockImplementation((url: string) => {
      if (url.includes("/students")) {
        return Promise.resolve({ data: mockStudents });
      }
      if (url.includes("/session")) {
        return Promise.resolve({ data: { subject_id: 2, status: "held", records: [] } });
      }
      return Promise.reject(new Error("Not found"));
    });

    const route = "/faculty/mark?section_id=1&section_name=2nd+CSM-A&subject_id=2&subject_name=OS&date=2026-08-10&periods=1,2";

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={[route]}>
          <MarkAttendance />
        </MemoryRouter>
      </AuthProvider>
    );

    // Wait for student roster to load
    await waitFor(() => {
      expect(screen.getByText(/Alice Smith/i)).toBeInTheDocument();
    });

    // 1. Student defaults to "present" under "same" mode
    const markButtons = screen.getAllByRole("button", { name: "P" });
    expect(markButtons.length).toBeGreaterThan(0);
    const samePButton = markButtons[0];
    expect(samePButton).toHaveClass("active");

    // 2. Click "Post Separately" to enable split mode
    const splitToggleBtn = screen.getByText(/post separately/i);
    fireEvent.click(splitToggleBtn);

    // 3. Verify P1 and P2 toggles appear and default to active
    await waitFor(() => {
      const activePresentButtons = screen.getAllByRole("button", { name: "P" }).filter((btn) => btn.classList.contains("active"));
      expect(activePresentButtons.length).toBe(2);
    });

    // 4. Change Period 2 status to "absent" (click 'A' next to P2)
    const absentButtons = screen.getAllByRole("button", { name: "A" });
    fireEvent.click(absentButtons[1]);

    // 5. Verify Period 2 is now absent
    expect(absentButtons[1]).toHaveClass("active");

    // 6. Click "Submit Attendance" and verify payload per-period overrides
    (api.post as any).mockResolvedValueOnce({ data: { status: "saved" } });
    const saveBtn = screen.getByRole("button", { name: /submit attendance/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "/faculty/attendance/post",
        expect.objectContaining({
          section_id: 1,
          subject_id: 2,
          date: "2026-08-10",
          period_numbers: [1, 2],
          client_submission_id: expect.any(String),
          per_period_overrides: {
            1: [{ student_id: 101, status: "present" }],
            2: [{ student_id: 101, status: "absent" }],
          },
        }),
        expect.objectContaining({ headers: expect.any(Object) })
      );
    });
  });

  it("fetches from backend and displays only scheduled periods (e.g., Period 3 and Period 5)", async () => {
    const mockStudents = [
      { id: 101, roll_no: "23CS01", name: "Alice Smith", order_no: 1 },
    ];

    (api.get as any).mockImplementation((url: string) => {
      if (url.includes("/scheduled-periods")) {
        return Promise.resolve({
          data: {
            scheduled_periods: [3, 5],
            periods_posted: [],
          },
        });
      }
      if (url.includes("/students")) {
        return Promise.resolve({ data: mockStudents });
      }
      if (url.includes("/session")) {
        return Promise.resolve({ data: null });
      }
      return Promise.reject(new Error("Not found"));
    });

    const route = "/faculty/mark?section_id=1&section_name=3rd+CSM-B&subject_id=2&subject_name=Deep+Learning&date=2026-08-31";

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={[route]}>
          <MarkAttendance />
        </MemoryRouter>
      </AuthProvider>
    );

    // Wait for roster and scheduled periods
    await waitFor(() => {
      expect(screen.getByText("Period 3")).toBeInTheDocument();
      expect(screen.getByText("Period 5")).toBeInTheDocument();
    });

    // Should NOT show Period 1, 2, 4, 6, 7
    expect(screen.queryByText("Period 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Period 2")).not.toBeInTheDocument();
    expect(screen.queryByText("Period 4")).not.toBeInTheDocument();
    expect(screen.queryByText("Period 6")).not.toBeInTheDocument();
    expect(screen.queryByText("Period 7")).not.toBeInTheDocument();

    // Verify posting both periods simultaneously
    (api.post as any).mockResolvedValueOnce({ data: { status: "saved" } });
    const saveBtn = screen.getByRole("button", { name: /submit attendance/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "/faculty/attendance/post",
        expect.objectContaining({
          section_id: 1,
          subject_id: 2,
          date: "2026-08-31",
          period_numbers: [3, 5],
          client_submission_id: expect.any(String),
        }),
        expect.objectContaining({ headers: expect.any(Object) })
      );
    });
  });
});
