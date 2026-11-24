import { redirect } from "next/navigation";

/** Applicants are managed inside each programme. */
export default function PartnerApplicantsPage() {
  redirect("/partner/programmes");
}
