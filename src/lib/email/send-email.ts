import "server-only";

import type { AppEnvConfig } from "@/config/env";

/** One transactional email. Keep `text` as the full message; `html` is optional. */
export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Where a reply goes, when that isn't the sending address. */
  replyTo?: string;
  /** Extra mail headers, e.g. List-Unsubscribe on marketing email (LEAD-04). */
  headers?: Record<string, string>;
};

export type EmailSender = {
  send(message: EmailMessage): Promise<void>;
};

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 10_000;

/**
 * Development and tests: prints the email (including its links) to the server
 * console instead of sending it. Never used outside development/test, because
 * staging and production require RESEND_API_KEY (src/config/env.ts).
 */
export function createConsoleEmailSender(log: (line: string) => void = console.info): EmailSender {
  return {
    send: async (message) => {
      log(JSON.stringify({ level: "info", event: "email.console", to: message.to, subject: message.subject, text: message.text }));
    },
  };
}

/** Resend over plain fetch (no SDK package). Failures throw without echoing the API response. */
export function createResendEmailSender(options: {
  apiKey: string;
  from: string;
  fetchImpl?: typeof fetch;
}): EmailSender {
  const fetchImpl = options.fetchImpl ?? fetch;
  return {
    send: async (message) => {
      const response = await fetchImpl(RESEND_ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: options.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          ...(message.html ? { html: message.html } : {}),
          ...(message.replyTo ? { reply_to: message.replyTo } : {}),
          ...(message.headers ? { headers: message.headers } : {}),
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`Email provider refused the message (status ${response.status})`);
    },
  };
}

/**
 * Staging/production without Resend settings: refuse to send rather than print the message,
 * so reset, sign-in and consent links can never end up in host logs (decision #7, 6 Dec).
 */
export function createUnconfiguredEmailSender(log: (line: string) => void = console.error): EmailSender {
  return {
    send: async () => {
      log(JSON.stringify({ level: "error", event: "email.not_configured" }));
      throw new Error("Email isn't set up on this server.");
    },
  };
}

/** Resend when configured; the console sender only in development/test; otherwise refuse. */
export function emailSenderFor(env: Pick<AppEnvConfig, "appEnv" | "resendApiKey" | "emailFrom">): EmailSender {
  if (env.resendApiKey && env.emailFrom) return createResendEmailSender({ apiKey: env.resendApiKey, from: env.emailFrom });
  if (env.appEnv === "development" || env.appEnv === "test") return createConsoleEmailSender();
  return createUnconfiguredEmailSender();
}
