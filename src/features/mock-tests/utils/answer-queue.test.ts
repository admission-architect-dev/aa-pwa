import { describe, expect, it } from "vitest";

import { AnswerQueue, formatClock, groupQuestions } from "./answer-queue";

describe("AnswerQueue (MOCK-04)", () => {
  it("answers autosave with increasing sequence numbers", () => {
    const queue = new AnswerQueue(4);
    queue.set("a", "one");
    queue.set("b", "two");
    queue.set("a", "three");
    expect(queue.take()).toEqual([
      { itemId: "a", value: "three", seq: 7 },
      { itemId: "b", value: "two", seq: 6 },
    ]);
  });

  it("offline saves retry on reconnect", () => {
    const queue = new AnswerQueue(0);
    queue.set("a", "one");
    expect(queue.take()).toHaveLength(1);
    expect(queue.hasPending).toBe(true);
    expect(queue.take()).toEqual([{ itemId: "a", value: "one", seq: 1 }]);
  });

  it("a change made while saving isn't lost when the older save succeeds", () => {
    const queue = new AnswerQueue(0);
    queue.set("a", "old");
    const batch = queue.take();
    queue.set("a", "new");
    queue.ack(batch);
    expect(queue.take()).toEqual([{ itemId: "a", value: "new", seq: 2 }]);
    queue.ack(queue.take());
    expect(queue.hasPending).toBe(false);
  });
});

describe("formatClock", () => {
  it("timer is computed from the remaining time and never goes negative", () => {
    expect(formatClock(20 * 60_000)).toBe("20:00");
    expect(formatClock(61_001)).toBe("1:02");
    expect(formatClock(-5)).toBe("0:00");
  });
});

describe("groupQuestions", () => {
  it("groups neighbouring questions of one type", () => {
    const questions = [
      { number: 1, type: "gap_fill" as const },
      { number: 2, type: "gap_fill" as const },
      { number: 3, type: "single_choice" as const },
    ];
    expect(groupQuestions(questions).map((group) => [group.type, group.first, group.last])).toEqual([
      ["gap_fill", 1, 2],
      ["single_choice", 3, 3],
    ]);
  });
});
