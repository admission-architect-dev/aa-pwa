import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { AUDIT_ACTION_LABELS, auditActionLabel, auditActorLabel } from "./audit-labels";

/** Every fixed audit action written in the code ("x.y" literals passed as `action`). */
function actionsInCode(): string[] {
  const root = join(process.cwd(), "src");
  const files = (readdirSync(root, { recursive: true }) as string[]).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
  const found = new Set<string>();
  for (const file of files) {
    const text = readFileSync(join(root, file), "utf8");
    if (!text.includes("recordAudit")) continue;
    for (const match of text.matchAll(/action:\s*(?:[^,}]*\?\s*)?"([a-z_]+\.[a-z_.]+)"(?:\s*:\s*"([a-z_]+\.[a-z_.]+)")?/g)) {
      found.add(match[1]!);
      if (match[2]) found.add(match[2]);
    }
  }
  return [...found].sort();
}

describe("audit action labels", () => {
  it("turns known actions into plain words", () => {
    expect(auditActionLabel("payment.paid")).toBe("Payment received");
    expect(auditActionLabel("user.role_changed")).toBe("Role changed");
    expect(auditActionLabel("internships.safeguarding_accepted")).toBe("Safeguarding code accepted");
  });

  it("shows the raw code for an action not in the map", () => {
    expect(auditActionLabel("lab.something_new")).toBe("lab.something_new");
    expect(auditActionLabel("constructor")).toBe("constructor");
  });

  it("has a label for every fixed action the code writes today", () => {
    const actions = actionsInCode();
    expect(actions.length).toBeGreaterThan(100);
    expect(actions.filter((action) => !(action in AUDIT_ACTION_LABELS))).toEqual([]);
  });

  it("labels are sentences, not codes", () => {
    for (const label of Object.values(AUDIT_ACTION_LABELS)) expect(label).toMatch(/^[A-Z][^._]*$/);
  });
});

describe("audit actor labels", () => {
  it("says who in words without the id", () => {
    expect(auditActorLabel("admin 2f1c0b8e-1111-4222-8333-944445555666")).toBe("An admin");
    expect(auditActorLabel("super_admin abc")).toBe("A super admin");
    expect(auditActorLabel("job auth.session-guard")).toBe("The system");
    expect(auditActorLabel("guest")).toBe("A visitor");
    expect(auditActorLabel("robot x")).toBe("Someone");
  });
});
