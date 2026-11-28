import { notFound } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import type { SessionUser } from "@/lib/auth/session";

import { getClientFormForViewer } from "../server/client-forms";
import { templateFor } from "../templates";
import { SignedFormDocument } from "./client-form-document";
import { CountersignForm } from "./countersign-form";
import { STATUS_LABEL } from "./status";

/** R100: a signed form for its student, their linked parent or document staff, with the next signature step if it's theirs. */
export async function SignedFormView({ user, formId }: { user: SessionUser; formId: string }) {
  const form = await getClientFormForViewer(user, formId);
  const template = form ? templateFor(form.templateKey, form.templateVersion) : null;
  if (!form || !template) notFound();
  const guardianStep = form.status === "awaiting_guardian" && user.role === "parent";
  const staffStep = form.status === "awaiting_staff" && user.permissions.has("document:manage");
  const signStep = guardianStep ? "guardian" : staffStep ? "staff" : null;
  return (
    <>
      <PageHeader title={template.title} description={`${form.studentName}. ${STATUS_LABEL[form.status]}.`} />
      <div className="mt-8 flex flex-col gap-8">
        {form.status === "completed" ? (
          <p>
            <a href={`/api/v1/client-forms?formId=${form.id}`} className="font-semibold text-brand-strong underline">
              Download the signed PDF
            </a>
          </p>
        ) : null}
        <SignedFormDocument template={template} form={form} />
        {signStep ? <CountersignForm formId={form.id} as={signStep} /> : null}
      </div>
    </>
  );
}
