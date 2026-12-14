import React, { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getOutboxItems, OutboxItem } from "../api/outbox";

interface SidebarLayoutProps {
  children: React.ReactNode;
}

export const SidebarLayout: React.FC<SidebarLayoutProps> = ({ children }) => {
  const { auth, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [conflicts, setConflicts] = useState<OutboxItem[]>([]);
  const [syncedMessage, setSyncedMessage] = useState("");

  useEffect(() => {
    const refreshPending = async () => {
      const items = await getOutboxItems().catch(() => []);
      setPendingCount(items.filter((i) => i.status === "pending").length);
      setConflicts(items.filter((i) => i.status === "conflict"));
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleOutboxSynced = (e: Event) => {
      const detail = (e as CustomEvent<{ synced: number }>).detail;
      if (detail?.synced > 0) {
        setSyncedMessage(
          detail.synced === 1
            ? "All offline sessions synced successfully."
            : `${detail.synced} offline sessions synced successfully.`
        );
        setTimeout(() => setSyncedMessage(""), 5000);
      }
      refreshPending();
    };

    refreshPending();
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("outbox-changed", refreshPending);
    window.addEventListener("outbox-synced", handleOutboxSynced);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("outbox-changed", refreshPending);
      window.removeEventListener("outbox-synced", handleOutboxSynced);
    };
  }, []);

  const isFaculty = auth?.role === "faculty";
  const isAdmin = auth?.role === "admin";
  const isSharedFaculty = auth?.role === "shared_faculty";

  // Auto-close sidebar on route change
  useEffect(() => {
    setIsSidebarOpen(false);
  }, [location.pathname]);

  // Close sidebar on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isSidebarOpen) {
        setIsSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSidebarOpen]);

  const handleSignOut = () => {
    logout();
    navigate("/login");
  };

  const getInitial = () => {
    if (auth?.fullName) return auth.fullName.charAt(0).toUpperCase();
    if (auth?.username) return auth.username.charAt(0).toUpperCase();
    return isFaculty || isSharedFaculty ? "F" : "A";
  };

  const facultyNav = [
    { label: "Home", path: "/faculty", icon: "home" },
    { label: "Records", path: "/faculty/records", icon: "monitoring" },
    { label: "Profile", path: "/faculty/profile", icon: "account_circle" },
  ];

  const sharedFacultyNav = [
    { label: "Post for myself", path: "/faculty", icon: "home" },
    { label: "Post for another", path: "/faculty/cover", icon: "swap_horiz" },
    { label: "Records", path: "/faculty/records", icon: "monitoring" },
    { label: "My Profile", path: "/faculty/profile", icon: "account_circle" },
  ];

  const adminNav = [
    { label: "Semester Rollover", path: "/admin/rollover", icon: "event_repeat" },
    { label: "Dashboard", path: "/admin", icon: "dashboard" },
    { label: "Faculty", path: "/admin/faculty", icon: "groups" },
    { label: "Subjects", path: "/admin/subjects", icon: "menu_book" },
    { label: "Students", path: "/admin/students", icon: "school" },
    { label: "Sections", path: "/admin/sections", icon: "view_agenda" },
    { label: "Timetable", path: "/admin/timetable", icon: "calendar_month" },
    { label: "Reports", path: "/admin/reports", icon: "analytics" },
    { label: "Audit Logs", path: "/admin/audit-logs", icon: "receipt_long" },
  ];

  const navItems = isSharedFaculty ? sharedFacultyNav : isFaculty ? facultyNav : isAdmin ? adminNav : [];

  return (
    <div className="app-layout">
      {/* Top Navigation Bar with 3 Horizontal Lines (Hamburger Menu) for Mobile & PWA */}
      <header className="mobile-topbar">
        <button
          className="hamburger-btn"
          aria-label="Toggle navigation menu"
          onClick={() => setIsSidebarOpen((prev) => !prev)}
        >
          <span className="hamburger-line"></span>
          <span className="hamburger-line"></span>
          <span className="hamburger-line"></span>
        </button>

        <div className="mobile-brand">
          <span className="brand-name">AttendHour</span>
          <span className="brand-badge">{isFaculty ? "Faculty" : "Admin"}</span>
        </div>

        <div
          className="mobile-avatar"
          onClick={() => setIsSidebarOpen(true)}
          role="button"
          tabIndex={0}
          aria-label="Open profile"
        >
          {getInitial()}
        </div>
      </header>

      {/* Backdrop overlay for mobile drawer */}
      {isSidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setIsSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Side Navigation Bar */}
      <aside className={`sidebar ${isSidebarOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-profile">
          <div className="avatar-circle">{getInitial()}</div>
          <div className="sidebar-profile-info">
            <div className="name">{auth?.fullName || (isFaculty ? "Faculty Member" : "System Administrator")}</div>
            <div className="subtitle">
              {auth?.username ? `@${auth.username}` : (isFaculty ? "Faculty Portal" : "Admin Console")}
            </div>
          </div>
          <button
            className="sidebar-close-btn"
            aria-label="Close navigation"
            onClick={() => setIsSidebarOpen(false)}
          >
            ✕
          </button>
        </div>

        <nav className="sidebar-menu">
          {navItems.map((item) => {
            const isActive =
              item.path === "/admin" || item.path === "/faculty"
                ? location.pathname === item.path
                : location.pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`sidebar-link ${isActive ? "active" : ""}`}
                onClick={() => setIsSidebarOpen(false)}
              >
                <span className="material-symbols-outlined">{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button className="sidebar-link" onClick={handleSignOut}>
            <span className="material-symbols-outlined">logout</span>
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="main-content">
        {(!isOnline || pendingCount > 0) && (
          <div
            role="status"
            style={{
              marginBottom: 12,
              padding: "8px 14px",
              borderRadius: 8,
              background: !isOnline ? "#fef3c7" : "#e0f2fe",
              color: !isOnline ? "#92400e" : "#075985",
              border: `1px solid ${!isOnline ? "#f59e0b" : "#38bdf8"}`,
              fontSize: "0.875rem",
              fontWeight: 500,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span>
              {!isOnline
                ? `Offline mode${pendingCount > 0 ? ` · ${pendingCount} attendance session${pendingCount === 1 ? "" : "s"} pending sync` : " · Working from cached data"}`
                : `Syncing ${pendingCount} pending offline session${pendingCount === 1 ? "" : "s"}…`}
            </span>
          </div>
        )}
        {syncedMessage && (
          <div
            role="status"
            style={{
              marginBottom: 12,
              padding: "8px 14px",
              borderRadius: 8,
              background: "#dcfce7",
              color: "#166534",
              border: "1px solid #4ade80",
              fontSize: "0.875rem",
              fontWeight: 500,
            }}
          >
            {syncedMessage}
          </div>
        )}
        {conflicts.map(item => (
          <div role="alert" className="card" key={item.id}>
            <strong>Offline attendance needs review</strong>
            <p>{item.payload.section_name || `Section ${item.payload.section_id}`} · {item.payload.date} · Periods {item.payload.period_numbers.join(", ")}</p>
            <p>{item.conflictDetails} The original attendance is retained on this device. Contact an admin before submitting a replacement.</p>
            <button className="btn secondary" onClick={() => {
              const url = URL.createObjectURL(new Blob([JSON.stringify(item, null, 2)], { type: "application/json" }));
              const link = document.createElement("a");
              link.href = url; link.download = `${item.id}.json`; link.click();
              URL.revokeObjectURL(url);
            }}>Download original submission</button>
          </div>
        ))}
        {children}
        <footer className="app-attribution">
          Developed by Senapathi Nagendra · CSMD · © 2026 All Rights Reserved
        </footer>
      </main>
    </div>
  );
};
