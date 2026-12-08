import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const ask = vi.hoisted(() => vi.fn());
vi.mock("../server/actions", () => ({ askAssistant: ask }));
vi.mock("@/features/auth/components/turnstile-widget", () => ({ TurnstileWidget: () => null }));

import { AssistantChat } from "./assistant-chat";

describe("AssistantChat", () => {
  it("fills the box with the question from the dashboard and doesn't send it", () => {
    const html = renderToStaticMarkup(<AssistantChat signedIn initialQuestion="  How much money do I need for a UK visa?  " />);
    expect(html).toMatch(/<textarea [^>]*>How much money do I need for a UK visa\?<\/textarea>/);
    expect(ask).not.toHaveBeenCalled();
  });

  it("keeps the topic prompt when there's no question", () => {
    expect(renderToStaticMarkup(<AssistantChat signedIn topic="UK visas" />)).toContain("Tell me about UK visas");
  });
});
