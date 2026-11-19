import type { ReactNode } from "react";

import { BrandMark } from "@/components/layout/brand-mark";

type AuthLayoutProps = {
  children: ReactNode;
};

export default function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-10">
      <BrandMark />
      <main
        id="main-content"
        className="mt-8 w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-sm sm:p-8"
      >
        {children}
      </main>
    </div>
  );
}
