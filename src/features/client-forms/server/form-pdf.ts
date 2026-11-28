import "server-only";

import { createDocumentPdf, type PdfBlock } from "@/lib/files/pdf";

import { type ClientFormTemplate, fieldsFor } from "../templates";
import type { ClientFormRecord } from "./client-form.model";

const ROLE_LABEL = { student: "Student", guardian: "Parent or guardian", staff: "For The Admission Architect" } as const;

function pkt(date: Date): string {
  // Pakistan time, written out so the record doesn't depend on the reader's time zone.
  const shifted = new Date(date.getTime() + 5 * 60 * 60 * 1000);
  return `${shifted.toISOString().slice(0, 16).replace("T", " ")} PKT (UTC+5)`;
}

/**
 * R100: the signed record. Everything the signers saw (wording, answers,
 * ticked boxes) plus each signature, when and from where, and the content hash.
 */
export function buildClientFormPdf(template: ClientFormTemplate, form: ClientFormRecord, studentName: string): Uint8Array {
  const blocks: PdfBlock[] = [
    { kind: "text", text: `THE ADMISSION ARCHITECT · ${template.formNumber.toUpperCase()}`, size: 9, bold: true },
    { kind: "text", text: template.title, size: 20, bold: true, gapBefore: 6 },
    { kind: "text", text: `Version ${template.version} · Signed electronically in the Admission Architect app`, size: 9, gapBefore: 2 },
    { kind: "text", text: template.intro, gapBefore: 14 },
  ];
  const heading = (text: string) => blocks.push({ kind: "text", text, size: 11, bold: true, gapBefore: 14 });

  heading("Details");
  for (const field of fieldsFor(template, form.minor)) {
    blocks.push({ kind: "text", text: `${field.label}: ${form.values[field.key] || "-"}`, gapBefore: 2 });
  }
  if (template.choice) {
    heading(template.choice.heading);
    const option = template.choice.options.find((o) => o.key === form.choice?.key);
    if (option) {
      blocks.push({ kind: "text", text: `${option.label}: ${option.fee}`, bold: true, gapBefore: 2 });
      if (option.detailLabel) blocks.push({ kind: "text", text: `${option.detailLabel}: ${form.choice?.detail || "-"}`, gapBefore: 2 });
      blocks.push({ kind: "text", text: `How it is paid: ${option.payment}`, gapBefore: 2 });
    }
    blocks.push({ kind: "text", text: template.choice.note, size: 9, gapBefore: 4 });
  }
  for (const block of template.blocks) {
    heading(block.heading);
    for (const paragraph of block.paragraphs ?? []) blocks.push({ kind: "text", text: paragraph, gapBefore: 2 });
    for (const bullet of block.bullets ?? []) blocks.push({ kind: "text", text: `- ${bullet}`, indent: 8, gapBefore: 2 });
  }
  heading("Consent");
  for (const consent of template.consents) {
    blocks.push({ kind: "text", text: `[${form.consents[consent.key] ? "X" : " "}] ${consent.required ? "REQUIRED" : "OPTIONAL"}: ${consent.label}`, gapBefore: 4 });
  }

  heading("Signatures");
  for (const signature of form.signatures) {
    blocks.push({ kind: "text", text: `${ROLE_LABEL[signature.role]}: ${signature.name}${signature.title ? `, ${signature.title}` : ""}`, bold: true, gapBefore: 10 });
    if (signature.method === "drawn") blocks.push({ kind: "strokes", strokes: signature.strokes });
    else blocks.push({ kind: "text", text: signature.name, size: 18, gapBefore: 6 });
    blocks.push({ kind: "text", text: `Signed ${pkt(signature.signedAt)} · ${signature.method === "drawn" ? "drawn on screen" : "typed name adopted as signature"} · IP ${signature.ip ?? "unknown"}`, size: 8, gapBefore: 2 });
  }

  heading("Record");
  blocks.push(
    { kind: "text", text: `Student: ${studentName}. Form ID: ${form._id}.`, size: 8, gapBefore: 2 },
    { kind: "text", text: `Content fingerprint (SHA-256): ${form.contentHash}`, size: 8, gapBefore: 2 },
    { kind: "text", text: "Each signer agreed that their typed name and signature are their electronic signature on this form. The fingerprint changes if any wording or answer changes.", size: 8, gapBefore: 2 },
  );
  return createDocumentPdf(blocks, `${template.title} - ${studentName}`);
}
