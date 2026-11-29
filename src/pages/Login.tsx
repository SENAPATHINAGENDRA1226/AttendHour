import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { saveOfflineCredentials, verifyOfflineLogin } from "../api/offlineAuth";
import { useAuth } from "../context/AuthContext";
import { AuthState } from "../types";
import Spinner from "../components/Spinner";
import ErrorBanner from "../components/ErrorBanner";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  function navigateByRole(role: string) {
    if (role === "admin") {
      navigate("/admin");
    } else if (role === "shared_faculty") {
      navigate("/faculty/select");
    } else {
      navigate("/faculty");
    }
  }

  async function attemptOfflineLogin(): Promise<boolean> {
    const result = await verifyOfflineLogin(username, password);
    if (result.status === "ok") {
      login(result.auth);
      navigateByRole(result.auth.role);
      return true;
    }
    if (result.status === "invalid_password") {
      setError("Invalid username or password.");
      return true;
    }
    setError("You are offline. Please connect to the internet once to sign in for the first time.");
    return false;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await attemptOfflineLogin();
        return;
      }

      const res = await api.post("/auth/login", { username, password });
      const authState: AuthState = {
        token: res.data.access_token,
        refreshToken: res.data.refresh_token,
        role: res.data.role,
        fullName: res.data.full_name,
        username,
      };
      await saveOfflineCredentials(username, password, authState);
      login(authState);
      navigateByRole(res.data.role);
    } catch (err: any) {
      if (!err?.response) {
        await attemptOfflineLogin();
      } else {
        setError(err?.response?.data?.detail || err?.message || "Login failed. Check your credentials.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-shell">
      <form className="login-card" onSubmit={handleSubmit}>
        <div className="login-header">
          <div className="login-icon" style={{ background: "transparent", boxShadow: "none", width: "auto", height: "auto", margin: "0 auto 16px" }}>
            <img src="/icons/Attend Final logo.png" alt="AttendHour Logo" style={{ height: 72, width: "auto", objectFit: "contain" }} />
          </div>
          <h1>AttendHour</h1>
          <p className="tagline">Department Attendance &amp; Academic Log</p>
        </div>

        <div className="form-grid" style={{ gridTemplateColumns: "1fr", gap: "14px" }}>
          <div>
            <label htmlFor="username">Username</label>
            <input id="username" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus disabled={loading} placeholder="Enter your username" />
          </div>
          <div>
            <label htmlFor="password">Password</label>
            <div className="password-wrapper">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
                placeholder="Enter your password"
              />
              <button
                type="button"
                className="toggle-password-btn"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
                aria-label={showPassword ? "Hide password" : "Show password visibility"}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
                    <line x1="1" y1="1" x2="23" y2="23"/>
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                    <circle cx="12" cy="12" r="3"/>
                  </svg>
                )}
              </button>
            </div>
          </div>
        </div>

        {error && <ErrorBanner message={error} onDismiss={() => setError("")} style={{ marginTop: 12, marginBottom: 4 }} />}
        <button className="btn large" type="submit" disabled={loading} style={{ width: "100%", marginTop: 12 }}>
          {loading ? <Spinner inline label="Signing in…" /> : "Sign in"}
        </button>
      </form>
      <footer className="app-attribution app-attribution--login">
        Developed by Senapathi Nagendra · CSMD · © 2026 All Rights Reserved
      </footer>
    </div>
  );
}

