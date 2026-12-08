import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/auth/server/actions", () => ({ inviteGuardian: vi.fn() }));

import { GuardianApprovalView } from "./guardian-approval-view";

const ASK = "Ask a parent or guardian to approve your account.";
const NOT_NEEDED = "Your account doesn&#x27;t need a parent&#x27;s approval.";

describe("/guardian", () => {
  it("shows only the 'doesn't need' line when no approval is needed", () => {
    const html = renderToStaticMarkup(<GuardianApprovalView waiting={false} />);
    expect(html).toContain(NOT_NEEDED);
    expect(html).not.toContain(ASK);
    expect(html).not.toContain("<form");
  });

  it("shows the ask, the reason and the form while waiting", () => {
    const html = renderToStaticMarkup(<GuardianApprovalView waiting />);
    expect(html).toContain(ASK);
    expect(html).toContain("under 18");
    expect(html).toContain("<form");
    expect(html).not.toContain(NOT_NEEDED);
  });
});
