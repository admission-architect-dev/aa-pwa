import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/auth/server/actions", () => ({ resetPassword: vi.fn() }));

import { ResetPasswordForm, tokenFromHash } from "./reset-password-form";

describe("reset link token after # (decision #7)", () => {
  it("reads the token from the fragment", () => {
    expect(tokenFromHash("#token=abc%2D123")).toBe("abc-123");
    expect(tokenFromHash("")).toBeNull();
    expect(tokenFromHash("#other=1")).toBeNull();
  });

  it("waits for the browser before deciding the link is incomplete; old ?token= links still work", () => {
    expect(renderToStaticMarkup(<ResetPasswordForm token={null} />)).toContain("Loading");
    expect(renderToStaticMarkup(<ResetPasswordForm token={null} />)).not.toContain("incomplete");
    expect(renderToStaticMarkup(<ResetPasswordForm token="old-link" />)).toContain('name="newPassword"');
  });
});
