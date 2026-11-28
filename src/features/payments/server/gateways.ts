import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import type { AppEnvConfig } from "@/config/env";
import { appSecretFor } from "@/lib/auth/auth";
import { newId } from "@/lib/db/base-schema";

import type { Currency, GatewayId } from "../constants/payment.constants";

/**
 * PAY-03: every payment provider sits behind this interface, so the order
 * logic never changes when the gateway does. Card data never reaches us: the
 * gateway hosts the payment page (SRD 4.5 step 3).
 */
export type GatewayEvent = {
  /** The gateway's own event id (PAY-02 idempotency). */
  eventId: string;
  type: "payment.succeeded" | "payment.failed";
  orderId: string;
  amountMinor: number;
  currency: string;
  gatewayRef: string | null;
};

export type PaymentGateway = {
  id: GatewayId;
  createSession(input: { orderId: string; amountMinor: number; currency: Currency; appUrl: string }): Promise<{ redirectUrl: string; sessionRef: string }>;
  /** Verifies the signature on the raw body. Returns null when it doesn't match (PAY-02: answer 401). */
  verifyWebhook(rawBody: string, headers: Headers): GatewayEvent | null;
  refund(input: { orderId: string; gatewayRef: string | null; amountMinor: number; currency: Currency }): Promise<{ refundRef: string }>;
};

// ─── Sandbox gateway ───────────────────────────────────────────────────────
// A stand-in until Admission Architect chooses its providers (SRD 8, decision #1).
// Its "hosted page" is /payments/sandbox/<order>, which signs a webhook with a
// key derived from AUTH_SECRET. Never available when APP_ENV is production.

const SANDBOX_HEADER = "x-sandbox-signature";

const sandboxEventSchema = z.object({
  id: z.string().min(1).max(100),
  type: z.enum(["payment.succeeded", "payment.failed"]),
  orderId: z.string().min(1).max(64),
  amountMinor: z.number().int().min(0),
  currency: z.string().min(3).max(3),
  ref: z.string().max(100).nullable(),
});

function sandboxKey(env: Pick<AppEnvConfig, "authSecret" | "appEnv">): Buffer {
  return createHmac("sha256", appSecretFor(env)).update("payments.sandbox.v1").digest();
}

export function signSandboxBody(rawBody: string, env: Pick<AppEnvConfig, "authSecret" | "appEnv">): string {
  return createHmac("sha256", sandboxKey(env)).update(rawBody).digest("hex");
}

/** Builds a signed sandbox webhook (used by the sandbox checkout page and tests). */
export function sandboxWebhook(
  event: { type: GatewayEvent["type"]; orderId: string; amountMinor: number; currency: string; id?: string },
  env: Pick<AppEnvConfig, "authSecret" | "appEnv">,
): { rawBody: string; headers: Headers } {
  const rawBody = JSON.stringify({ id: event.id ?? `evt_${newId()}`, type: event.type, orderId: event.orderId, amountMinor: event.amountMinor, currency: event.currency, ref: `sbx_pay_${event.orderId}` });
  return { rawBody, headers: new Headers({ [SANDBOX_HEADER]: signSandboxBody(rawBody, env) }) };
}

function sandboxGateway(env: AppEnvConfig): PaymentGateway {
  return {
    id: "sandbox",
    createSession: async ({ orderId }) => ({ redirectUrl: `/payments/sandbox/${orderId}`, sessionRef: `sbx_${newId()}` }),
    verifyWebhook: (rawBody, headers) => {
      const given = headers.get(SANDBOX_HEADER) ?? "";
      const expected = signSandboxBody(rawBody, env);
      if (!/^[0-9a-f]{64}$/.test(given) || !timingSafeEqual(Buffer.from(given, "hex"), Buffer.from(expected, "hex"))) return null;
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        return null;
      }
      const event = sandboxEventSchema.safeParse(parsed);
      if (!event.success) return null;
      return { eventId: event.data.id, type: event.data.type, orderId: event.data.orderId, amountMinor: event.data.amountMinor, currency: event.data.currency, gatewayRef: event.data.ref };
    },
    refund: async ({ orderId }) => ({ refundRef: `sbx_refund_${orderId}_${newId()}` }),
  };
}

export function sandboxAllowed(env: Pick<AppEnvConfig, "appEnv">): boolean {
  return env.appEnv !== "production";
}

/**
 * PAY-03: the gateway for a currency. Local (PKR) and international (USD/GBP)
 * gateways are configured here once chosen; until then the sandbox serves both
 * outside production, and production refuses checkout (no gateway).
 */
export function gatewayForCurrency(_currency: Currency, env: AppEnvConfig): PaymentGateway | null {
  return sandboxAllowed(env) ? sandboxGateway(env) : null;
}

export function gatewayById(id: string, env: AppEnvConfig): PaymentGateway | null {
  if (id === "sandbox" && sandboxAllowed(env)) return sandboxGateway(env);
  return null;
}
