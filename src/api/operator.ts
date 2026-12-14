// This is a capture hint only. The server always validates the authenticated account.
export function captureOperatorId(): number | undefined {
  const raw = localStorage.getItem("attendance_auth");
  try {
    const auth = raw ? JSON.parse(raw) : null;
    if (auth?.role === "faculty") {
      const encoded = auth.token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const id = Number(JSON.parse(atob(encoded)).sub);
      return Number.isInteger(id) && id > 0 ? id : undefined;
    }
    const id = Number(localStorage.getItem("operator_faculty_id"));
    return Number.isInteger(id) && id > 0 ? id : undefined;
  } catch {
    return undefined;
  }
}
