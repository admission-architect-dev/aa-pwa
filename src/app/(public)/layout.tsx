import type { ReactNode } from "react";

import { PublicFooter } from "@/components/layout/public-footer";
import { PublicHeader } from "@/components/layout/public-header";
import { JsonLd } from "@/components/seo/json-ld";
import { ArchieLauncher } from "@/features/knowledge-base/components/archie-launcher";
import { ORGANIZATION_JSON_LD } from "@/lib/seo/json-ld";

type PublicLayoutProps = {
  children: ReactNode;
};

export default function PublicLayout({ children }: PublicLayoutProps) {
  return (
    <>
      {/* Site-wide organisation details for search engines (owner-approved fields only). */}
      <JsonLd data={ORGANIZATION_JSON_LD} />
      <PublicHeader />
      <main id="main-content" className="bg-surface pb-16">
        {children}
      </main>
      <PublicFooter />
      <ArchieLauncher placement="public" />
    </>
  );
}
