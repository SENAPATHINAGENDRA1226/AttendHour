import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { getOutboxItems, OutboxItem } from "../../api/outbox";
import { Section, Student, Subject, Faculty, FacultyAllocation, TimetableEntry } from "../../types";

type Review = { section: Section; selected: number; held_back: number; needing_review: number; issues: string[]; selected_source_ids: number[]; activated_at?: string; activated_by?: number };
const label = (s: Section) => `${s.display_name} · ${s.academic_year} · Semester ${s.semester_number || "unconfirmed"} · ${s.lifecycle}`;
export default function SemesterRollover() {
  const [sections, setSections] = useState<Section[]>([]);
  const [departments, setDepartments] = useState<{id:number; name:string}[]>([]);
  const [department, setDepartment] = useState("");
  const [sourceId, setSourceId] = useState(0);
  const source = sections.find(s => s.id === sourceId);
  const [roster, setRoster] = useState<Student[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [review, setReview] = useState<Review | null>(null);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<OutboxItem[]>([]);
  const [mapping, setMapping] = useState({semester_number: 1, start_date:"", end_date:""});
  const [form, setForm] = useState({academic_year:"", year:1, name:"A", semester_number:1, start_date:"", end_date:""});
  const [slot, setSlot] = useState({subject_id:0, faculty_id:0, day_of_week:0, period_number:1});
  const [slots, setSlots] = useState<TimetableEntry[]>([]);
  const [allocations, setAllocations] = useState<FacultyAllocation[]>([]);
  const [file, setFile] = useState<File | null>(null);
  async function load() {
    const [s,d,sub,f] = await Promise.all([api.get("/admin/sections"),api.get("/admin/departments"),api.get("/admin/subjects"),api.get("/admin/faculty")]);
    setSections(s.data); setDepartments(d.data); setSubjects(sub.data); setFaculty(f.data.filter((x: Faculty) => x.is_active));
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch(e:any) { const detail=e.response?.data?.detail; setError(Array.isArray(detail) ? detail.join("; ") : detail || e.message); } finally {setBusy(false);}
  }
  useEffect(() => { run(load); const refresh=()=>getOutboxItems().then(setPending); refresh(); window.addEventListener("outbox-changed",refresh); return ()=>window.removeEventListener("outbox-changed",refresh); }, []);
  async function refreshReview(id: number) {
    const [r, t, a] = await Promise.all([
      api.get<Review>(`/admin/rollover/${id}/review`),
      api.get<TimetableEntry[]>("/admin/timetable"),
      api.get<FacultyAllocation[]>("/admin/allocations"),
    ]);
    setReview(r.data);
    setSlots(t.data.filter(slot => slot.section_id === id));
    setAllocations(a.data.filter(allocation => allocation.section_id === id));
    return r.data;
  }
  async function choose(id: number) {
    setSourceId(id); setReview(null); setStep(1);
    const src=sections.find(s=>s.id===id); if(!src)return;
    const r=await api.get(`/admin/sections/${id}/students`); setRoster(r.data); setSelected(r.data.filter((s:Student)=>s.is_active).map((s:Student)=>s.id));
    setMapping({semester_number:1,start_date:src.semester_start_date||"",end_date:src.semester_end_date||""});
    const year=Number(src.academic_year.slice(0,4))+(src.semester_number===2?1:0);
    setForm({academic_year:`${year}-${String(year+1).slice(-2)}`,year:src.year+(src.semester_number===2?1:0),semester_number:src.semester_number===1?2:1,name:src.name,start_date:"",end_date:""});
    const draft=sections.find(s=>s.source_section_id===id);
    if(draft){const result=await refreshReview(draft.id); setSelected(result.selected_source_ids); setForm({academic_year:draft.academic_year,year:draft.year,name:draft.name,semester_number:draft.semester_number||1,start_date:draft.semester_start_date||"",end_date:draft.semester_end_date||""});}
  }
  async function save() {
    const result=await api.put(`/admin/rollover/${sourceId}/draft`, {...form, student_ids:selected});
    await refreshReview(result.data.section.id);
    await load();
    setMessage("Draft saved. You can leave and resume it here.");
    setStep(3);
  }
  const completed=review?.section.lifecycle==="active";
  return <div className="card">
    <h2>Semester Rollover</h2>
    <p>Prepare a new class while keeping the original roster and attendance intact.</p>
    <nav aria-label="Rollover steps" style={{display:"flex",gap:8,flexWrap:"wrap"}}>{["Choose classes","Preview promotion","Set up classes","Review and activate"].map((text,i)=><button key={text} className="btn secondary" disabled={busy || (i>0&&!source?.semester_number) || (i>1&&!review)} onClick={()=>{setStep(i+1); if(i===3&&review)run(async()=>{await refreshReview(review.section.id);});}} aria-current={step===i+1?"step":undefined}>{i+1}. {text}</button>)}</nav>
    {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
    {step===1&&<>
      <label>Source department<select value={department} onChange={e=>setDepartment(e.target.value)}><option value="">All departments</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Source semester, year and section<select value={sourceId||""} disabled={busy} onChange={e=>run(()=>choose(Number(e.target.value)))}><option value="">Choose source class</option>{sections.filter(s=>s.lifecycle!=="draft"&&!s.is_archived&&(!department||s.department_id===Number(department))).map(s=><option key={s.id} value={s.id}>{label(s)}</option>)}</select></label>
      {source&&!source.semester_number&&<fieldset><legend>Confirm legacy mapping — semester cannot be inferred safely</legend>
        <label>Source semester<select value={mapping.semester_number} onChange={e=>setMapping({...mapping,semester_number:Number(e.target.value)})}><option value={1}>Semester 1</option><option value={2}>Semester 2</option></select></label>
        <label>Source start<input type="date" value={mapping.start_date} onChange={e=>setMapping({...mapping,start_date:e.target.value})}/></label>
        <label>Source end<input type="date" value={mapping.end_date} onChange={e=>setMapping({...mapping,end_date:e.target.value})}/></label>
        <button className="btn" disabled={busy||!mapping.start_date||!mapping.end_date} onClick={()=>run(async()=>{await api.post(`/admin/rollover/${sourceId}/confirm`,mapping); await load(); const startYear=Number(source!.academic_year.slice(0,4))+(mapping.semester_number===2?1:0); setForm({...form, semester_number:mapping.semester_number===1?2:1, year:source!.year+(mapping.semester_number===2?1:0), academic_year:`${startYear}-${String(startYear+1).slice(-2)}`}); setMessage("Mapping confirmed. Choose the destination details below.");})}>Confirm source mapping</button>
      </fieldset>}
      {source?.semester_number===2&&source.year===4?<><p>Final-year class: close this semester without creating a fifth-year class.</p><button className="btn" disabled={busy||source.lifecycle==="closed"} onClick={()=>run(async()=>{await api.post(`/admin/rollover/${sourceId}/close`);await load();setMessage("Semester closed. Historical attendance remains available.");})}>Close final semester</button></>:source?.semester_number? <fieldset disabled={busy||completed||source.lifecycle==="closed"}><legend>Destination class</legend>
        <label>Academic year<input value={form.academic_year} onChange={e=>setForm({...form,academic_year:e.target.value})}/></label>
        <label>Study year<input type="number" min={1} max={4} value={form.year} onChange={e=>setForm({...form,year:Number(e.target.value)})}/></label>
        <label>Semester<select value={form.semester_number} onChange={e=>setForm({...form,semester_number:Number(e.target.value)})}><option value={1}>1</option><option value={2}>2</option></select></label>
        <label>Section<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
        <label>Start date<input type="date" value={form.start_date} onChange={e=>setForm({...form,start_date:e.target.value})}/></label>
        <label>End date<input type="date" value={form.end_date} onChange={e=>setForm({...form,end_date:e.target.value})}/></label>
        <button className="btn" onClick={()=>setStep(2)}>Preview promotion</button>
      </fieldset>:null}
    </>}
    {step===2&&<><h3>Choose students to promote</h3><p>{selected.length} selected · {roster.length-selected.length} held back · {roster.filter(s=>!s.is_active).length} inactive students needing review</p>
      <fieldset disabled={busy}><button className="btn secondary" onClick={()=>setSelected(roster.filter(s=>s.is_active).map(s=>s.id))}>Select active students</button>
      {roster.map(s=><label key={s.id} style={{display:"block",padding:6}}><input type="checkbox" checked={selected.includes(s.id)} onChange={e=>setSelected(e.target.checked?[...selected,s.id]:selected.filter(id=>id!==s.id))}/> {s.order_no}. {s.roll_no} — {s.name}{!s.is_active&&" (review inactive enrollment)"}</label>)}
      <button className="btn" onClick={()=>run(async()=>{if(completed&&review){const r=await api.post(`/admin/rollover/${review.section.id}/enroll`,{student_ids:selected});setReview(r.data);setMessage("Selected source students are enrolled; existing enrollments were retained.");}else await save();})}>{completed?"Enroll selected source students":"Save draft and continue"}</button></fieldset></>}
    {step===3&&review&&<><h3>{label(review.section)}</h3><p>These settings apply only to this destination class.</p><fieldset disabled={busy||completed}>
      <label>Subject<select value={slot.subject_id} onChange={e=>setSlot({...slot,subject_id:Number(e.target.value)})}><option value={0}>Choose subject</option>{subjects.map(s=><option value={s.id} key={s.id}>{s.name} ({s.code})</option>)}</select></label>
      <label>Faculty<select value={slot.faculty_id} onChange={e=>setSlot({...slot,faculty_id:Number(e.target.value)})}><option value={0}>Choose faculty</option>{faculty.map(f=><option value={f.id} key={f.id}>{f.full_name}</option>)}</select></label>
      <label>Day<select value={slot.day_of_week} onChange={e=>setSlot({...slot,day_of_week:Number(e.target.value)})}>{["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((d,i)=><option key={d} value={i}>{d}</option>)}</select></label>
      <label>Period<input type="number" min={1} max={8} value={slot.period_number} onChange={e=>setSlot({...slot,period_number:Number(e.target.value)})}/></label>
      <button className="btn" disabled={!slot.subject_id||!slot.faculty_id} onClick={()=>run(async()=>{await api.post("/admin/timetable",{...slot,section_id:review.section.id}); await refreshReview(review.section.id);})}>Add offering and timetable slot</button>
      <button className="btn secondary" disabled={!slot.subject_id || !slot.faculty_id} onClick={() => run(async () => {
        await api.post(`/admin/faculty/${slot.faculty_id}/allocations`, {
          subject_id: slot.subject_id, section_ids: [review.section.id],
        });
        await refreshReview(review.section.id);
      })}>Assign faculty to offering</button>
      <ul>{allocations.map(allocation => <li key={allocation.id}>
        {allocation.subject_name} — {allocation.faculty_name}
        <button onClick={() => run(async () => {
          await api.delete(`/admin/allocations/${allocation.id}`);
          await refreshReview(review.section.id);
        })}>Remove allocation</button>
      </li>)}</ul>
      <p>Create reusable subjects in <a href="/admin/subjects" target="_blank" rel="noreferrer">Subjects</a>, then <button className="btn secondary" onClick={()=>run(load)}>Refresh subjects</button>.</p>
      <label>Import timetable CSV/XLSX<input type="file" accept=".csv,.xlsx" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>
      <p>Columns: faculty_username, section_display_name, subject_code, day_of_week, period_number, session_type. Use the exact destination class name: <strong>{review.section.display_name}</strong>.</p>
      <button className="btn secondary" disabled={!file} onClick={()=>run(async()=>{const data=new FormData();data.append("file",file!);const r=await api.post(`/admin/timetable/upload?target_section_id=${review.section.id}`,data);await refreshReview(review.section.id);setMessage(`Imported ${r.data.inserted}, updated ${r.data.updated}. ${r.data.errors.join("; ")}`);})}>Import into this draft</button>
      <ul>{slots.map(t=><li key={t.id}>Day {t.day_of_week+1}, period {t.period_number}: {subjects.find(s=>s.id===t.subject_id)?.name} — {faculty.find(f=>f.id===t.faculty_id)?.full_name} <button onClick={()=>run(async()=>{await api.delete(`/admin/timetable/${t.id}`);await refreshReview(review.section.id);})}>Remove slot</button></li>)}</ul>
      </fieldset><button className="btn" disabled={busy} onClick={()=>run(async()=>{await refreshReview(review.section.id);setStep(4);})}>Review readiness</button></>}
    {step===4&&review&&<><h3>Review rollover</h3><p>Source: {source&&label(source)}</p><p>Destination: {label(review.section)}</p><p>{review.section.semester_start_date} to {review.section.semester_end_date}</p><p>{review.selected} promoted · {review.held_back} held back · {review.needing_review} needing review</p>
      <p>{pending.filter(i=>i.payload.section_id===sourceId).length} queued submissions for the source class are visible on this device. Other offline devices may have additional submissions that the server cannot see.</p>
      <p>Old submissions remain tied to their original class and can sync within its dates and edit window. Closed semesters remain available in reports.</p>
      {review.issues.length?<ul role="alert">{review.issues.map(i=><li key={i}>{i}</li>)}</ul>:<p>Setup checks passed.</p>}
      {completed?<p role="status">Activated by user {review.activated_by} at {review.activated_at}. Retrying will not duplicate enrollments.</p>:<button className="btn" disabled={busy||review.issues.length>0} onClick={()=>run(async()=>{const r=await api.post(`/admin/rollover/${review.section.id}/activate`);setReview(r.data);await load();setMessage("Semester activated. The source class history is preserved.");})}>{busy?"Activating…":"Activate semester"}</button>}
    </>}
  </div>;
}
