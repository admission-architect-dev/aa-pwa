import type { ReactNode } from "react";
import clsx from "clsx";

type FormAlertProps = {
  tone: "error" | "success";
  children: ReactNode;
};

/** A message at the top of a form, announced to screen readers when it appears. */
export function FormAlert({ tone, children }: FormAlertProps) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={clsx(
        "rounded-[14px] border px-4 py-3 text-sm",
        tone === "error" ? "border-danger/30 bg-danger-soft text-danger" : "border-success/30 bg-success-soft text-success",
      )}
    >
      {children}
    </div>
  );
}
