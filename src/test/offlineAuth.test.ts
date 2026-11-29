import { describe, it, expect, beforeEach } from "vitest";
import { saveOfflineCredentials, verifyOfflineLogin } from "../api/offlineAuth";
import { AuthState } from "../types";

describe("offlineAuth", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("saves salted credentials and verifies valid offline login", async () => {
    const auth: AuthState = {
      token: "access-123",
      refreshToken: "refresh-456",
      role: "faculty",
      fullName: "Dr. Rao",
      username: "rao.csmd",
    };

    await saveOfflineCredentials("rao.csmd", "secret123", auth);

    const okResult = await verifyOfflineLogin("rao.csmd", "secret123");
    expect(okResult.status).toBe("ok");
    if (okResult.status === "ok") {
      expect(okResult.auth).toEqual(auth);
    }

    const wrongPass = await verifyOfflineLogin("rao.csmd", "wrongpass");
    expect(wrongPass.status).toBe("invalid_password");

    const unknownUser = await verifyOfflineLogin("unknown", "secret123");
    expect(unknownUser.status).toBe("not_found");
  });
});
