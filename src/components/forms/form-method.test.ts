import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * R150: our forms are sent by JavaScript (`onSubmit`). If someone presses the button before
 * the page's JavaScript has loaded, the browser sends the form itself, and without a `method`
 * it uses GET, which puts every field, passwords included, in the page address (browser
 * history, server logs). `method="post"` keeps them out of the address.
 */

/** Features whose forms carry personal details: every JavaScript form in them must post. */
const PERSONAL_FEATURES = ["applications", "auth", "bookings", "client-forms", "document-vault", "internships", "leads", "profiles", "service-requests", "support", "university-finder"];
/** Fields about a person that also turn up in other features (marks, refund reasons, staff comments). */
const PERSONAL_NAMES = /^["{`]*(gradeScore|comment|reason|feedback-)/;

type FormTag = { line: number; posts: boolean; hasOnSubmit: boolean; password: boolean; personal: boolean };
type LooseField = { line: number; password: boolean };

function attribute(tag: ts.JsxOpeningLikeElement, name: string): string {
  for (const property of tag.attributes.properties) {
    if (ts.isJsxAttribute(property) && property.name.getText() === name) return property.initializer?.getText() ?? "";
  }
  return "";
}

/** Every <form> in a file, and any password or contact field that isn't inside one. */
function readForms(source: string): { forms: FormTag[]; loose: LooseField[] } {
  const file = ts.createSourceFile("form.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const forms: FormTag[] = [];
  const loose: LooseField[] = [];
  const lineOf = (node: ts.Node) => file.getLineAndCharacterOfPosition(node.getStart()).line + 1;

  const visit = (node: ts.Node, form: FormTag | null) => {
    let current = form;
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const type = attribute(node, "type");
      // `includes`, so a show/hide switch such as type={shown ? "text" : "password"} counts too.
      const password = type.includes("password");
      const contact = type === '"email"' || type === '"tel"' || attribute(node, "autoComplete").includes("one-time-code");
      if (current) {
        current.password ||= password;
        current.personal ||= contact || PERSONAL_NAMES.test(attribute(node, "name"));
      } else if (password || contact) {
        loose.push({ line: lineOf(node), password });
      }
    }
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "form") {
      const tag = node.openingElement;
      current = { line: lineOf(node), posts: attribute(tag, "method") === '"post"', hasOnSubmit: attribute(tag, "onSubmit") !== "", password: false, personal: false };
      forms.push(current);
    }
    ts.forEachChild(node, (child) => visit(child, current));
  };
  visit(file, null);
  return { forms, loose };
}

/** Lines of the forms (or fields) that would put a password in the address. */
function unsafePasswordLines(source: string): number[] {
  const { forms, loose } = readForms(source);
  const unsafe = forms.filter((form) => form.password && !form.posts).map((form) => form.line);
  // A password field outside a <form> (passed to a wrapper) is only safe if every form in the file posts.
  const fileIsSafe = forms.length > 0 && forms.every((form) => form.posts);
  return [...unsafe, ...loose.filter((field) => field.password && !fileIsSafe).map((field) => field.line)];
}

function unsafePersonalLines(source: string, personalFeature: boolean): number[] {
  const { forms, loose } = readForms(source);
  const fileIsSafe = forms.length > 0 && forms.every((form) => form.posts);
  return [
    ...forms.filter((form) => !form.posts && (form.personal || (personalFeature && form.hasOnSubmit))).map((form) => form.line),
    ...loose.filter((field) => !field.password && !fileIsSafe).map((field) => field.line),
  ];
}

function componentFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return componentFiles(path);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path.replace(/\\/g, "/")] : [];
  });
}

describe("R150: an early press never puts private fields in the address", () => {
  const files = componentFiles("src").map((path) => ({ path, source: readFileSync(path, "utf8") }));

  it('every form with a password field has method="post"', () => {
    expect(files.flatMap(({ path, source }) => unsafePasswordLines(source).map((line) => `${path}:${line}`))).toEqual([]);
  });

  it('every form with personal details or a one-time code has method="post"', () => {
    const offenders = files.flatMap(({ path, source }) => {
      const feature = /^src\/features\/([^/]+)\//.exec(path)?.[1] ?? "";
      return unsafePersonalLines(source, PERSONAL_FEATURES.includes(feature)).map((line) => `${path}:${line}`);
    });
    expect(offenders).toEqual([]);
  });

  it("finds the password forms it is meant to guard", () => {
    const guarded = files.filter(({ source }) => readForms(source).forms.some((form) => form.password)).map(({ path }) => path.split("/").at(-1));
    expect(guarded).toEqual(expect.arrayContaining(["sign-in-form.tsx", "sign-up-form.tsx", "reset-password-form.tsx", "guardian-consent-panel.tsx", "security-panel.tsx", "connect-google-form.tsx", "privacy-panel.tsx"]));
  });

  it("catches a password form with no method, method get, or a show/hide field", () => {
    const form = (attributes: string, type = 'type="password"') => `export const F = () => <form ${attributes}><TextField name="p" ${type} /></form>;`;
    expect(unsafePasswordLines(form("onSubmit={send}"))).toEqual([1]);
    expect(unsafePasswordLines(form('onSubmit={send} method="get"'))).toEqual([1]);
    expect(unsafePasswordLines(form("onSubmit={send}", 'type={shown ? "text" : "password"}'))).toEqual([1]);
    expect(unsafePasswordLines(form('method="post" onSubmit={send}'))).toEqual([]);
  });

  it("catches a password field outside any form it can check", () => {
    expect(unsafePasswordLines('export const F = () => <Shell><input name="p" type="password" /></Shell>;')).toEqual([1]);
  });
});
