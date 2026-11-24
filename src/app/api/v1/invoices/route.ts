import { downloadInvoiceDefinition } from "@/features/payments/server/invoices";
import { defineRoute } from "@/lib/access/define-route";

/** PAY-07: an invoice or credit note PDF, for its buyer, the beneficiary or payment staff. */
export const GET = defineRoute({
  ...downloadInvoiceDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(Buffer.from(file.bytes), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${file.number.replace(/[^\w-]/g, "")}.pdf"`,
        "X-Content-Type-Options": "nosniff",
      },
    }),
});
