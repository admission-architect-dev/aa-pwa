import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "About us",
  description: "Admission Architect is a study-abroad service based in Lahore, Pakistan, helping students worldwide plan their admission.",
};

// Facts only from SRD section 1 (decision 2026-11-24). The team can expand this page later.
const FREE_TOOLS = [
  { href: "/cost-calculator", label: "Estimate your costs" },
  { href: "/ielts-sample", label: "Try a free IELTS reading test" },
  { href: "/assistant", label: "Ask the AI assistant" },
  { href: "/guides", label: "Read our guides" },
] as const;

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader title="About us" />
      <div className="mt-8 max-w-prose space-y-4 text-lg">
        <p>
          Admission Architect is a study-abroad service based in Lahore, Pakistan. We help students around the world plan
          their university admission.
        </p>
        <p>
          You can start with our free tools today. If you&apos;d rather talk it through, <Link href="/contact">contact our team</Link>.
        </p>
      </div>
      <ul className="mt-8 grid max-w-prose gap-2">
        {FREE_TOOLS.map((tool) => (
          <li key={tool.href}>
            <Link href={tool.href} className="font-semibold text-brand-strong">
              {tool.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
