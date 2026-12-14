import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import SemesterRollover from "../pages/admin/SemesterRollover";
import { api } from "../api/client";

vi.mock("../api/client", () => ({ api: { get: vi.fn(), put: vi.fn() } }));
vi.mock("../api/outbox", () => ({ getOutboxItems: async () => [] }));

it("resumes a draft with the saved promotion selection and the original source roster", async () => {
  const source = { id: 30, department_id: 1, year: 3, name: "A", display_name: "Third Year A",
    academic_year: "2026-27", semester_number: 2, lifecycle: "active" };
  const draft = { ...source, id: 40, source_section_id: 30, year: 4, display_name: "Fourth Year A",
    academic_year: "2027-28", semester_number: 1, lifecycle: "draft",
    semester_start_date: "2027-07-01", semester_end_date: "2027-12-01" };
  vi.mocked(api.get).mockImplementation(async (url) => {
    switch (url) {
      case "/admin/sections": return { data: [source, draft] };
      case "/admin/departments": return { data: [{ id: 1, name: "Engineering" }] };
      case "/admin/sections/30/students":
        return { data: [
          { id: 100, order_no: 1, roll_no: "A1", name: "Anu", is_active: true },
          { id: 101, order_no: 2, roll_no: "A2", name: "Bela", is_active: true },
        ] };
      case "/admin/rollover/40/review":
        return { data: { section: draft, selected_source_ids: [100], selected: 1, held_back: 1, needing_review: 0, issues: [] } };
      default: return { data: [] };
    }
  });
  render(<SemesterRollover />);
  await screen.findByRole("option", { name: /Third Year A/ });
  fireEvent.change(screen.getByLabelText("Source semester, year and section"), { target: { value: "30" } });
  expect(await screen.findByDisplayValue("2027-07-01")).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole("button", { name: /preview promotion/i })[0]);
  expect(await screen.findByRole("checkbox", { name: /Anu/ })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: /Bela/ })).not.toBeChecked();
  expect(screen.getByText(/1 selected · 1 held back/)).toBeInTheDocument();
});
