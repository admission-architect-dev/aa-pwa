import "server-only";

import { z } from "zod";

import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import type { GuardDefinition } from "@/lib/access/guard";
import { UserModel } from "@/lib/auth/user.model";
import { op, withTransaction } from "@/lib/db/connect";
import type { ServerDeps } from "@/lib/server-deps";
import { HOUR_MS } from "@/lib/time/clock";
import { formatInZone } from "@/lib/time/zoned";

import { BookingModel, MentorProfileModel } from "./booking.model";
import { releaseExpiredHolds } from "./booking-flow";

type JobDeps = Pick<ServerDeps, "env" | "clock" | "email">;

const REMINDERS = [
  { field: "reminder24SentAt", hours: 24 },
  { field: "reminder1SentAt", hours: 1 },
] as const;

/**
 * Bookings job (every 5 minutes): releases expired holds (BOOK-02) and sends
 * 24-hour and 1-hour reminders (BOOK-06). Each reminder is claimed with an
 * atomic flag first, so a restarted or overlapping run never sends it twice.
 */
export async function runBookingsJob(deps: JobDeps): Promise<{ released: number; reminders: number }> {
  const now = deps.clock.now();
  const released = (await withTransaction((session) => releaseExpiredHolds(now, session))).length;

  let reminders = 0;
  for (const reminder of REMINDERS) {
    const due = await BookingModel.find(
      { status: "confirmed", [reminder.field]: null, startAt: op({ $gt: now, $lte: new Date(now.getTime() + reminder.hours * HOUR_MS) }) },
      { _id: 1 },
    )
      .limit(200)
      .lean();
    for (const { _id } of due) {
      const claimed = await BookingModel.findOneAndUpdate({ _id, status: "confirmed", [reminder.field]: null }, { $set: { [reminder.field]: now } }, { returnDocument: "after" }).lean();
      if (!claimed) continue;
      // The 24-hour reminder isn't needed if the 1-hour one is already due.
      if (reminder.hours === 24 && claimed.startAt.getTime() - now.getTime() <= HOUR_MS) continue;
      const [users, mentorProfile, studentProfile] = await Promise.all([
        UserModel.find({ _id: op({ $in: [claimed.studentId, claimed.mentorId] }) }, { name: 1 }).lean(),
        MentorProfileModel.findById(claimed.mentorId, { timeZone: 1 }).lean(),
        BookingModel.db.collection<{ _id: string; timeZone?: string | null }>("profiles").findOne({ _id: claimed.studentId }, { projection: { timeZone: 1 } }),
      ]);
      const name = (id: string) => users.find((user) => user._id === id)?.name ?? "";
      const queued = [
        ...(await notify(claimed.studentId, "booking.reminder", { otherName: name(claimed.mentorId), startsAt: formatInZone(claimed.startAt, studentProfile?.timeZone ?? "Asia/Karachi"), bookingId: claimed._id }, deps)).deliveryIds,
        ...(await notify(claimed.mentorId, "booking.reminder", { otherName: name(claimed.studentId), startsAt: formatInZone(claimed.startAt, mentorProfile?.timeZone ?? "Asia/Karachi"), bookingId: claimed._id }, deps)).deliveryIds,
      ];
      await sendQueuedEmails(queued, deps);
      reminders += 1;
    }
  }
  return { released, reminders };
}

const noInput = z.object({});

/** POST /api/v1/jobs/bookings, every 5 minutes, with the job secret. */
export const bookingsJobDefinition = {
  name: "jobs.bookings",
  access: { kind: "job" },
  input: noInput,
  handler: async (_input, ctx) => runBookingsJob(ctx.deps),
} satisfies GuardDefinition<typeof noInput, { released: number; reminders: number }>;
