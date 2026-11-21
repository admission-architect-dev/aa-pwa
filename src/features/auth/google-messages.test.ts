import { describe, expect, it } from "vitest";

import { googleLinkMessage, googleSignInMessage } from "./google-messages";

describe("AUTH-04 Google error messages", () => {
  it("tells someone with an existing password account how to link (the linking prompt)", () => {
    expect(googleSignInMessage("account_not_linked")).toBe(
      "An account with this email already exists. Sign in with your password, then connect Google in Settings → Security. Forgot it? Reset your password first.",
    );
  });

  it("tells staff and blocked accounts to use email and password instead (RBAC-04: no Google for Admin)", () => {
    expect(googleSignInMessage("unable_to_create_session")).toBe(
      "This account can't sign in with Google. Staff accounts sign in with email, password and a two-step code. No password yet? Use \"Forgot password\" to set one.",
    );
  });

  it("says plainly when the person cancelled at Google", () => {
    expect(googleSignInMessage("access_denied")).toBe("Google sign-in was cancelled.");
  });

  it("asks people who hit the rate limit to wait (shared networks: campus wifi, mobile carriers)", () => {
    expect(googleSignInMessage("rate_limited")).toBe("Too many Google sign-ins from your network just now. Wait a few minutes and try again.");
  });

  it("falls back to a generic message for any other code, never echoing it", () => {
    const message = googleSignInMessage("<script>alert(1)</script>");
    expect(message).toBe("We couldn't sign you in with Google. Try again, or use your email and password.");
  });

  it("shows nothing without an error", () => {
    expect(googleSignInMessage(undefined)).toBeNull();
    expect(googleSignInMessage(["account_not_linked", "x"])).toBeNull();
  });

  it("explains link failures on the Settings page", () => {
    expect(googleLinkMessage("email_does_not_match")).toBe("That Google account uses a different email. Choose the Google account with this account's email.");
    expect(googleLinkMessage("account_already_linked_to_different_user")).toBe("That Google account is already connected to another Admission Architect account.");
    expect(googleLinkMessage("access_denied")).toBe("Connecting Google was cancelled.");
    expect(googleLinkMessage("anything")).toBe("We couldn't connect Google. Try again.");
    expect(googleLinkMessage(undefined)).toBeNull();
  });
});
