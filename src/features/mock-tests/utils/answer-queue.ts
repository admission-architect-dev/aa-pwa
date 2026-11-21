import type { MockItemType } from "../constants/mock.constants";

export type QueuedAnswer = { itemId: string; value: string; seq: number };

/**
 * MOCK-04: answers waiting to reach the server. An answer leaves only once its
 * exact version is acknowledged, so a failed save or a newer edit is sent again.
 */
export class AnswerQueue {
  private seq: number;
  private readonly pending = new Map<string, QueuedAnswer>();

  constructor(lastSeq: number) {
    this.seq = lastSeq;
  }

  get hasPending(): boolean {
    return this.pending.size > 0;
  }

  set(itemId: string, value: string): void {
    this.seq += 1;
    this.pending.set(itemId, { itemId, value, seq: this.seq });
  }

  take(): QueuedAnswer[] {
    return [...this.pending.values()];
  }

  ack(batch: readonly QueuedAnswer[]): void {
    for (const answer of batch) {
      if (this.pending.get(answer.itemId)?.seq === answer.seq) this.pending.delete(answer.itemId);
    }
  }
}

export function formatClock(remainingMs: number): string {
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function groupQuestions<T extends { number: number; type: MockItemType }>(questions: readonly T[]) {
  const groups: { type: MockItemType; first: number; last: number; questions: T[] }[] = [];
  for (const question of questions) {
    const current = groups.at(-1);
    if (current?.type === question.type) {
      current.last = question.number;
      current.questions.push(question);
    } else {
      groups.push({ type: question.type, first: question.number, last: question.number, questions: [question] });
    }
  }
  return groups;
}
