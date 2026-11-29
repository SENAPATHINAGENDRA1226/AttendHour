import { AuthState } from "../types";

const OFFLINE_CREDS_KEY = "attendhour_offline_credentials";

interface OfflineCredentialEntry {
  username: string;
  salt: string;
  passwordHash: string;
  auth: AuthState;
  savedAt: number;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateSalt(): string {
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return toHex(bytes.buffer);
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

async function hashPasswordWithSalt(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", encoded);
    return toHex(digest);
  }
  // Deterministic fallback for non-secure contexts where crypto.subtle is unavailable
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

function readStore(): Record<string, OfflineCredentialEntry> {
  try {
    const raw = localStorage.getItem(OFFLINE_CREDS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/**
 * Caches a salted password hash and AuthState after a successful online login
 * so the user can sign back in even while offline or in airplane mode.
 */
export async function saveOfflineCredentials(
  username: string,
  password: string,
  auth: AuthState
): Promise<void> {
  const key = username.trim().toLowerCase();
  if (!key) return;
  const salt = generateSalt();
  const passwordHash = await hashPasswordWithSalt(password, salt);
  const store = readStore();
  store[key] = {
    username: username.trim(),
    salt,
    passwordHash,
    auth,
    savedAt: Date.now(),
  };
  localStorage.setItem(OFFLINE_CREDS_KEY, JSON.stringify(store));
}

/**
 * Verifies credentials locally when offline and returns the cached AuthState if valid.
 */
export async function verifyOfflineLogin(
  username: string,
  password: string
): Promise<{ status: "ok"; auth: AuthState } | { status: "not_found" } | { status: "invalid_password" }> {
  const key = username.trim().toLowerCase();
  const store = readStore();
  const entry = store[key];
  if (!entry) {
    return { status: "not_found" };
  }
  const candidateHash = await hashPasswordWithSalt(password, entry.salt);
  if (candidateHash !== entry.passwordHash) {
    return { status: "invalid_password" };
  }
  return { status: "ok", auth: entry.auth };
}
