import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { Section, Subject, MonthlyReportRow } from "../../types";
import Spinner from "../../components/Spinner";
import ErrorBanner from "../../components/ErrorBanner";
import CollegeAttendanceReport from "./CollegeAttendanceReport";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export default function AdminReports() {
  const [reportType, setReportType] = useState<"college_pdf" | "monthly_register">("college_pdf");
  const now = new Date();
  const [sections, setSections] = useState<Section[]>([]);
  const [loadingSections, setLoadingSections] = useState(true);
  const [sectionsError, setSectionsError] = useState("");

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(false);

  const [sectionId, setSectionId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [year, setYear] = useState(String(now.getFullYear()));
  const [month, setMonth] = useState(String(now.getMonth() + 1));

  const [rows, setRows] = useState<MonthlyReportRow[]>([]);
  const [dayKeys, setDayKeys] = useState<string[]>([]);

  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadingSem, setDownloadingSem] = useState(false);
  const [downloadingFaculty, setDownloadingFaculty] = useState(false);
  const [error, setError] = useState("");

  async function downloadSemReport() {
    if (!sectionId) return;
    setDownloadingSem(true);
    setError("");
    try {
      const response = await api.get("/admin/reports/comprehensive/download", {
        params: { section_id: sectionId },
        responseType: "blob",
      });
      const blob = new Blob([response.data], { type: "text/csv;charset=utf-8;" });
      const secName = selectedSectionObj ? selectedSectionObj.display_name.replace(/\s+/g, "_") : `sec_${sectionId}`;
      const filename = `Sem_Attendance_Report_${secName}.csv`;
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || "Failed to download semester report.");
    } finally {
      setDownloadingSem(false);
    }
  }

  async function downloadFacultyList() {
    setDownloadingFaculty(true);
    try {
      const res = await api.get("/admin/faculty/download", { responseType: "blob" });
      const blob = new Blob([res.data], { type: "text/csv;charset=utf-8;" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const todayStr = new Date().toISOString().slice(0, 10);
      link.setAttribute("download", `faculty_list_${todayStr}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || "Failed to download faculty list.");
    } finally {
      setDownloadingFaculty(false);
    }
  }


  async function loadSections() {
    setLoadingSections(true);
    setSectionsError("");
    try {
      const secRes = await api.get<Section[]>("/admin/sections");
      setSections(secRes.data.filter((section: Section) => section.lifecycle !== "draft"));
      if (secRes.data.length > 0) setSectionId(String(secRes.data[0].id));
    } catch (err: any) {
      setSectionsError(err?.response?.data?.detail || err?.message || "Failed to load sections.");
    } finally {
      setLoadingSections(false);
    }
  }

  async function loadSubjects(secId: string) {
    if (!secId) {
      setSubjects([]);
      setSubjectId("");
      return;
    }
    setLoadingSubjects(true);
    try {
      const subRes = await api.get<Subject[]>("/admin/subjects", { params: { section_id: secId } });
      const validSubs = subRes.data.filter((s) => !["00", "01"].includes(s.code));
      setSubjects(validSubs);
      if (validSubs.length > 0) {
        setSubjectId(String(validSubs[0].id));
      } else {
        setSubjectId("");
      }
    } catch {
      setSubjects([]);
      setSubjectId("");
    } finally {
      setLoadingSubjects(false);
    }
  }

  useEffect(() => {
    loadSections();
  }, []);

  useEffect(() => {
    loadSubjects(sectionId);
  }, [sectionId]);

  async function loadReport(e?: React.FormEvent) {
    e?.preventDefault();
    if (!sectionId || !subjectId) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.get<MonthlyReportRow[]>("/admin/reports/monthly", {
        params: { section_id: sectionId, subject_id: subjectId, year, month },
      });
      setRows(res.data);
      const keys = new Set<string>();
      res.data.forEach((r) => Object.keys(r.day_wise).forEach((k) => keys.add(k)));
      setDayKeys(Array.from(keys).sort());
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || "Failed to load report.");
    } finally {
      setLoading(false);
    }
  }

  async function downloadFinalReport() {
    if (!sectionId || !subjectId) return;
    setDownloading(true);
    setError("");
    try {
      const response = await api.get("/admin/reports/monthly/download", {
        params: { section_id: sectionId, subject_id: subjectId, year, month },
        responseType: "blob",
      });
      const blob = new Blob([response.data], { type: "text/csv" });
      const filename = `attendance_section${sectionId}_subject${subjectId}_${year}-${String(month).padStart(2, "0")}.csv`;
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || "Failed to download final report.");
    } finally {
      setDownloading(false);
    }
  }

  function handlePrintMonthly() {
    let style = document.getElementById("dynamic-print-orientation");
    if (!style) {
      style = document.createElement("style");
      style.id = "dynamic-print-orientation";
      document.head.appendChild(style);
    }
    style.innerHTML = `@page { size: A4 landscape !important; margin: 6mm 8mm !important; }`;
    setTimeout(() => {
      window.print();
    }, 100);
  }

  const selectedSectionObj = sections.find((s) => String(s.id) === String(sectionId));
  const selectedSubjectObj = subjects.find((s) => String(s.id) === String(subjectId));

  return (
    <div>
      <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
        <div>
          <h1 className="page-heading" style={{ margin: 0 }}>Attendance Reports</h1>
          <p className="page-subheading" style={{ margin: "4px 0 0 0" }}>
            Official college attendance registers, subject breakdowns, and administrative records.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn secondary"
            onClick={downloadFacultyList}
            disabled={downloadingFaculty}
            style={{ fontSize: "0.8125rem", display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 14px" }}
          >
            {downloadingFaculty ? <Spinner inline label="Downloading…" /> : "📥 Download Faculty List"}
          </button>

          {/* Tab Toggle */}
          <div style={{ display: "inline-flex", background: "#e2e8f0", padding: 3, borderRadius: 6 }}>

            <button
              type="button"
              className="btn"
              style={{
                padding: "6px 14px",
                fontSize: "0.8125rem",
                background: reportType === "college_pdf" ? "#0f172a" : "transparent",
                color: reportType === "college_pdf" ? "#ffffff" : "#475569",
                border: "none",
                boxShadow: reportType === "college_pdf" ? "0 2px 4px rgba(0,0,0,0.1)" : "none",
              }}
              onClick={() => setReportType("college_pdf")}
            >
              📋 Official College Attendance Sheet (PDF Style)
            </button>
            <button
              type="button"
              className="btn"
              style={{
                padding: "6px 14px",
                fontSize: "0.8125rem",
                background: reportType === "monthly_register" ? "#0f172a" : "transparent",
                color: reportType === "monthly_register" ? "#ffffff" : "#475569",
                border: "none",
                boxShadow: reportType === "monthly_register" ? "0 2px 4px rgba(0,0,0,0.1)" : "none",
              }}
              onClick={() => setReportType("monthly_register")}
            >
              📅 Monthly Day-Wise Register
            </button>
          </div>
        </div>
      </div>

      {reportType === "college_pdf" ? (
        <CollegeAttendanceReport defaultSectionId={sectionId} />
      ) : (
        <>
          {sectionsError && <ErrorBanner message={sectionsError} onRetry={loadSections} />}
          {error && <ErrorBanner message={error} onRetry={() => loadReport()} />}

          <div className="card no-print">
            <form onSubmit={loadReport} className="form-grid">
              <div>
                <label>Section</label>
                <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} required disabled={loadingSections || loading}>
                  <option value="">{loadingSections ? "Loading…" : "Select section…"}</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>{s.display_name} · {s.academic_year} · Semester {s.semester_number || "unconfirmed"} ({s.lifecycle || "active"})</option>
                  ))}
                </select>
              </div>

              <div>
                <label>Subject</label>
                <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} required disabled={!sectionId || loadingSubjects || loading}>
                  <option value="">{loadingSubjects ? "Loading subjects…" : "Select subject…"}</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label>Month</label>
                <select value={month} onChange={(e) => setMonth(e.target.value)} disabled={loading}>
                  {MONTHS.map((m, i) => (
                    <option key={m} value={i + 1}>{m}</option>
                  ))}
                </select>
              </div>

              <div>
                <label>Year</label>
                <input value={year} onChange={(e) => setYear(e.target.value)} disabled={loading} />
              </div>

              <div style={{ alignSelf: "end", display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button className="btn" type="submit" disabled={loading || !sectionId || !subjectId}>
                  {loading ? <Spinner inline label="Loading report…" /> : "View Report"}
                </button>

                <button
                  className="btn secondary"
                  type="button"
                  onClick={downloadFinalReport}
                  disabled={downloading || !sectionId || !subjectId}
                  style={{ display: "flex", alignItems: "center", gap: 6 }}
                >
                  {downloading ? <Spinner inline label="Downloading…" /> : "📥 Download Monthly (CSV)"}
                </button>

                <button
                  className="btn secondary"
                  type="button"
                  onClick={downloadSemReport}
                  disabled={downloadingSem || !sectionId}
                  style={{ display: "flex", alignItems: "center", gap: 6, backgroundColor: "#f0fdfa", color: "#0f766e", borderColor: "#99f6e4", fontWeight: 600 }}
                  title="Download complete cumulative semester report up to today/cutoff date"
                >
                  {downloadingSem ? <Spinner inline label="Downloading…" /> : "📥 Download Sem Report (CSV)"}
                </button>
              </div>
            </form>
          </div>

          {loading && <Spinner label="Generating attendance report…" />}

          {!loading && rows.length > 0 && (
            <div className="card printable-monthly-report" style={{ overflowX: "auto" }}>
              {/* Printable header rendered only during print/PDF */}
              <div className="printable-only-header" style={{ marginBottom: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: "2px solid #000", paddingBottom: 6 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: "14pt", fontWeight: 800 }}>ATTENDANCE REGISTER (MONTHLY)</h2>
                    <div style={{ fontSize: "9pt", color: "#333", marginTop: 2 }}>
                      Department of Computer Science &amp; Engineering
                    </div>
                  </div>
                  <div style={{ textAlign: "right", fontSize: "8pt", color: "#555" }}>
                    Orientation: Landscape (16:9 / A4 Wide)
                  </div>
                </div>
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: "8pt", marginTop: 6, padding: "4px 0" }}>
                  <span><strong>Section:</strong> {selectedSectionObj?.display_name || sectionId}</span>
                  <span><strong>Subject:</strong> {selectedSubjectObj ? `${selectedSubjectObj.name} (${selectedSubjectObj.code})` : subjectId}</span>
                  <span><strong>Month:</strong> {MONTHS[Number(month) - 1]} {year}</span>
                  <span><strong>Students:</strong> {rows.length}</span>
                  <span><strong>Generated:</strong> {new Date().toLocaleDateString()}</span>
                </div>
              </div>

              <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 8 }}>
                <h3 style={{ margin: 0, fontSize: "1rem" }}>Monthly Report Data ({rows.length} Students)</h3>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="btn secondary" onClick={downloadFinalReport} disabled={downloading}>
                    📥 Download CSV
                  </button>
                  <button
                    className="btn primary"
                    onClick={handlePrintMonthly}
                    style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    title="Export / Download as Landscape PDF"
                  >
                    <span>📄 Download PDF (Landscape)</span>
                  </button>
                </div>
              </div>

              <table className="data-table">
                <thead>
                  <tr>
                    <th>Roll No</th>
                    <th>Name</th>
                    {dayKeys.map((k) => (
                      <th key={k}>{k.split("-").slice(2).join(" ")}</th>
                    ))}
                    <th>Held</th>
                    <th>Present</th>
                    <th>Absent</th>
                    <th>%</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.student_id}>
                      <td className="mono">{r.roll_no}</td>
                      <td>{r.name}</td>
                      {dayKeys.map((k) => (
                        <td key={k} className="mono" style={{ color: r.day_wise[k] === "A" ? "var(--absent)" : "var(--present)" }}>
                          {r.day_wise[k] ?? "-"}
                        </td>
                      ))}
                      <td className="mono">{r.total_held}</td>
                      <td className="mono">{r.total_present}</td>
                      <td className="mono">{r.total_absent}</td>
                      <td className="mono">{r.percentage}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

