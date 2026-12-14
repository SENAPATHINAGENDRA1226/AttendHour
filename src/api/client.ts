import axios from "axios";

const defaultBaseUrl = import.meta.env.DEV
  ? "/api"
  : (import.meta.env.VITE_API_BASE_URL || "https://hourlogix-backend.onrender.com");

export const api = axios.create({
  baseURL: defaultBaseUrl,
});

const AUTH_STORAGE_KEY = "attendance_auth";
let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const raw = localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) return null;
  const auth = JSON.parse(raw);
  if (!auth?.refreshToken) return null;

  try {
    const res = await axios.post(`${defaultBaseUrl}/auth/refresh`, {
      refresh_token: auth.refreshToken,
    });
    const newToken: string = res.data.access_token;
    const updatedAuth = { ...auth, token: newToken };
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updatedAuth));
    window.dispatchEvent(new CustomEvent("auth-token-refreshed", { detail: updatedAuth }));
    return newToken;
  } catch (err: any) {
    // Only invalidate session if server explicitly rejects the refresh token
    if (err?.response?.status === 401 || err?.response?.status === 403) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      window.location.href = "/login";
    }
    throw err;
  }
}

api.interceptors.request.use((config) => {
  const raw = localStorage.getItem(AUTH_STORAGE_KEY);
  if (raw) {
    const auth = JSON.parse(raw);
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${auth.token}`;
  }
  const operatorId = localStorage.getItem("operator_faculty_id");
  if (operatorId && !config.headers.has("X-Operator-Faculty-Id")) {
    config.headers = config.headers ?? {};
    config.headers["X-Operator-Faculty-Id"] = operatorId;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const originalRequest = err?.config;
    const status = err?.response?.status;
    const url: string = originalRequest?.url || "";

    // Never log out on network/offline errors
    if (!err?.response) {
      return Promise.reject(err);
    }

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !url.includes("/auth/login") &&
      !url.includes("/auth/refresh")
    ) {
      originalRequest._retry = true;
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      const auth = raw ? JSON.parse(raw) : null;

      if (auth?.refreshToken) {
        try {
          if (!refreshPromise) {
            refreshPromise = refreshAccessToken().finally(() => {
              refreshPromise = null;
            });
          }
          const newToken = await refreshPromise;
          if (newToken) {
            originalRequest.headers = originalRequest.headers ?? {};
            originalRequest.headers.Authorization = `Bearer ${newToken}`;
            return api(originalRequest);
          }
        } catch {
          return Promise.reject(err);
        }
      }

      localStorage.removeItem(AUTH_STORAGE_KEY);
      window.location.href = "/login";
    }

    return Promise.reject(err);
  }
);
