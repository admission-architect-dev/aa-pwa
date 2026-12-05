import type { ReactNode } from "react";

import { PublicFooter } from "@/components/layout/public-footer";
import { PublicHeader } from "@/components/layout/public-header";
import { ArchieLauncher } from "@/features/knowledge-base/components/archie-launcher";

type PublicLayoutProps = {
  children: ReactNode;
};

export default function PublicLayout({ children }: PublicLayoutProps) {
  return (
    <>
      <PublicHeader />
      <main id="main-content" className="bg-surface pb-16">
        {children}
      </main>
      <PublicFooter />
      <ArchieLauncher placement="public" />
    </>
  );
}
