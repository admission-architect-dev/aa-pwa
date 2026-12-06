import { describe, expect, it } from "vitest";

import { gmtOffsetText, offsetMinutes, timeZoneLabel, timeZoneOptions } from "./time-zones";

const WINTER = new Date("2026-12-05T00:00:00Z");
const SUMMER = new Date("2026-07-05T00:00:00Z");

describe("time-zone labels (same on every machine and ICU version)", () => {
  it("works out offsets from the zone's clock, including half and quarter hours", () => {
    expect(offsetMinutes("Asia/Karachi", WINTER)).toBe(300);
    expect(offsetMinutes("Europe/London", WINTER)).toBe(0);
    expect(offsetMinutes("Europe/London", SUMMER)).toBe(60);
    expect(offsetMinutes("Asia/Kolkata", WINTER)).toBe(330);
    expect(offsetMinutes("Asia/Kathmandu", WINTER)).toBe(345);
    expect(offsetMinutes("America/St_Johns", WINTER)).toBe(-210);
    expect(offsetMinutes("America/New_York", WINTER)).toBe(-300);
    expect(offsetMinutes("Not/AZone", WINTER)).toBeNull();
  });

  it("writes GMT, GMT+5, GMT+5:30 and GMT-3:30", () => {
    expect(gmtOffsetText(0)).toBe("GMT");
    expect(gmtOffsetText(300)).toBe("GMT+5");
    expect(gmtOffsetText(330)).toBe("GMT+5:30");
    expect(gmtOffsetText(345)).toBe("GMT+5:45");
    expect(gmtOffsetText(-210)).toBe("GMT-3:30");
    expect(gmtOffsetText(-300)).toBe("GMT-5");
  });

  it("labels the IANA name with its offset, and follows daylight saving", () => {
    expect(timeZoneLabel("Asia/Karachi", WINTER)).toBe("Asia/Karachi (GMT+5)");
    expect(timeZoneLabel("Europe/London", WINTER)).toBe("Europe/London (GMT)");
    expect(timeZoneLabel("Europe/London", SUMMER)).toBe("Europe/London (GMT+1)");
    expect(timeZoneLabel("America/St_Johns", WINTER)).toBe("America/St Johns (GMT-3:30)");
    expect(timeZoneLabel("Not/AZone", WINTER)).toBe("Not/AZone");
  });

  it("always includes the zones asked for, and keeps the IANA name as the code", () => {
    const options = timeZoneOptions(WINTER, ["Europe/London", "Asia/Karachi"]);
    expect(options.find((option) => option.code === "Europe/London")?.name).toBe("Europe/London (GMT)");
    expect(options.find((option) => option.code === "Asia/Karachi")?.name).toBe("Asia/Karachi (GMT+5)");
  });
});
