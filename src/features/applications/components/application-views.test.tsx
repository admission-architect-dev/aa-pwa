import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ApplicationSummary } from "../server/applications";

const fixtures = vi.hoisted(() => ({ list: [] as ApplicationSummary[] }));

vi.mock("../server/applications", () => ({
  canManageApplications: async () => true,
  listApplications: async () => fixtures.list,
  hasCalendarFeed: async () => false,
  getApplication: vi.fn(),
}));
vi.mock("@/features/settings/server/settings", () => ({ getSetting: async () => ["GB"] }));
vi.mock("@/lib/server-deps", () => ({ getServerDeps: () => ({ clock: { now: () => new Date("2026-12-03T10:00:00Z") } }) }));
vi.mock("./application-forms", () => ({ ApplicationForm: () => <form>FORM</form>, CalendarFeedControls: () => null, ApproveItemButton: () => null, DeleteApplicationButton: () => null }));

import { APPLICATION_STATUSES } from "../constants";
import { ApplicationList, STATUS_TONES, summaryCounts } from "./application-views";

const user = { id: "student-1", role: "student" } as never;
const app = (overrides: Partial<ApplicationSummary>): ApplicationSummary => ({
  id: "a1",
  universityName: "Test University",
  courseName: "MSc Data Science",
  country: "GB",
  intake: { month: 9, year: 2027 },
  route: "ucas",
  deadline: "2027-01-15",
  deadlineFlagged: false,
  daysLeft: 9,
  status: "documents_pending",
  statusLabel: "Documents pending",
  checklistDone: 7,
  checklistTotal: 11,
  ...overrides,
});
const render = async (list: ApplicationSummary[]) => {
  fixtures.list = list;
  return renderToStaticMarkup(await ApplicationList({ user, studentId: "student-1", detailBasePath: "/command-center", showCalendar: true }));
};

describe("applications tracker", () => {
  it("gives every status a pill colour", () => {
    for (const status of APPLICATION_STATUSES) expect(STATUS_TONES[status]).toBeDefined();
  });

  it("counts the four summary tiles from the list", () => {
    expect(summaryCounts(["planning", "ready", "documents_pending", "submitted", "interview", "offer_conditional", "enrolled", "rejected"])).toEqual([
      { label: "Planning", value: 2 },
      { label: "Documents pending", value: 1 },
      { label: "Submitted", value: 2 },
      { label: "Offers", value: 2 },
    ]);
  });

  it("shows each application's status as a word, in the table and in the phone cards", async () => {
    const html = await render([app({}), app({ id: "a2", status: "submitted", statusLabel: "Submitted" })]);
    expect(html.match(/Documents pending<\/span>/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain("<table");
    expect(html).toMatch(/<ul class="[^"]*md:hidden/);
    expect(html).toContain("7/11");
    expect(html).toContain("9 days left");
  });

  it("keeps the empty state and the add form for a new student", async () => {
    const html = await render([]);
    expect(html).toContain("No applications yet");
    expect(html).toContain("FORM");
    expect(html).not.toContain("<table");
  });
});
