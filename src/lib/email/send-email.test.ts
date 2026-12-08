import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createConsoleEmailSender, createUnconfiguredEmailSender, emailSenderFor } from "./send-email";

const message = { to: "a@example.com", subject: "Reset your password", text: "https://app.test/reset-password#token=SECRET123" };

describe("email senders never print links outside development/test (decision #7)", () => {
  it("staging and production without Resend refuse to send and log no message content", async () => {
    const log = vi.fn();
    await expect(createUnconfiguredEmailSender(log).send(message)).rejects.toThrow("Email isn't set up");
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0]?.[0])).not.toMatch(/SECRET123|a@example\.com|Reset your password/);
  });

  it("picks the console sender only in development and test", () => {
    const unset = { resendApiKey: null, emailFrom: null };
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const infos = vi.spyOn(console, "info").mockImplementation(() => {});
    for (const appEnv of ["staging", "production"] as const) {
      void emailSenderFor({ ...unset, appEnv }).send(message).catch(() => {});
    }
    expect(infos).not.toHaveBeenCalled();
    void emailSenderFor({ ...unset, appEnv: "development" }).send(message);
    expect(infos).toHaveBeenCalledTimes(1);
    errors.mockRestore();
    infos.mockRestore();
  });

  it("the development console sender still shows the link, for local testing", async () => {
    const log = vi.fn();
    await createConsoleEmailSender(log).send(message);
    expect(String(log.mock.calls[0]?.[0])).toContain("SECRET123");
  });
});
