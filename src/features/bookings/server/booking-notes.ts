import "server-only";

import { z } from "zod";

import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { AppError } from "@/lib/errors/app-error";
import { DAY_MS } from "@/lib/time/clock";

import { NOTE_EDIT_DAYS, NOTE_MAX_CHARS } from "../constants/booking.constants";
import { BookingModel, BookingNoteModel } from "./booking.model";

const noteSchema = z.object({
  bookingId: z.uuid(),
  body: z.string().trim().min(1, "Write something").max(NOTE_MAX_CHARS, `Use ${NOTE_MAX_CHARS} characters or fewer`),
  actionItems: z.array(z.string().trim().min(1).max(300)).max(20),
  private: z.boolean(),
});

/**
 * BOOK-07: the mentor's notes and action items. Within 7 days of a version
 * it's edited in place; after that an edit creates the next version.
 */
export const saveNoteDefinition = {
  name: "bookings.save-note",
  access: { kind: "permission", permission: "booking:confirm" },
  input: noteSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const booking = await BookingModel.findById(input.bookingId).lean();
    if (!booking || booking.mentorId !== user.id) throw new AppError("NOT_FOUND", "Booking not found.");
    if (!["confirmed", "completed", "no_show"].includes(booking.status)) throw new AppError("INVALID_STATE", "Notes can be added to confirmed or finished sessions.");
    const now = ctx.deps.clock.now();
    const latest = await BookingNoteModel.findOne({ bookingId: booking._id }).sort({ version: -1 }).lean();
    let version: number;
    if (latest && now.getTime() - latest.createdAt.getTime() < NOTE_EDIT_DAYS * DAY_MS) {
      await BookingNoteModel.updateOne({ _id: latest._id }, { $set: { body: input.body, actionItems: input.actionItems, private: input.private, updatedAt: now } });
      version = latest.version;
    } else {
      version = (latest?.version ?? 0) + 1;
      await BookingNoteModel.create([{ bookingId: booking._id, version, body: input.body, actionItems: input.actionItems, private: input.private, authorId: user.id, createdAt: now, updatedAt: now }]);
    }
    await recordAudit({ actor: actorOf(user), action: "booking.note_saved", targetType: "booking", targetId: booking._id, meta: ctx.meta, after: { version, private: input.private } });
    if (!input.private && !latest) {
      const deps = ctx.deps;
      ctx.defer(async () => {
        const mentor = await UserModel.findById(user.id, { name: 1 }).lean();
        const result = await notify(booking.studentId, "booking.notes_shared", { mentorName: mentor?.name ?? "Your mentor", bookingId: booking._id }, deps);
        await sendQueuedEmails(result.deliveryIds, deps);
      });
    }
    return { version };
  },
} satisfies GuardDefinition<typeof noteSchema, { version: number }>;

export type NoteView = { version: number; body: string; actionItems: string[]; private: boolean; updatedAt: string };

/** The latest note the viewer may see: students never see private notes. */
export async function latestNoteFor(user: SessionUser, booking: { _id: string; mentorId: string }): Promise<NoteView | null> {
  const isMentor = booking.mentorId === user.id || user.permissions.has("booking:manage");
  const note = await BookingNoteModel.findOne({ bookingId: booking._id, ...(isMentor ? {} : { private: false }) }).sort({ version: -1 }).lean();
  return note ? { version: note.version, body: note.body, actionItems: note.actionItems, private: note.private, updatedAt: note.updatedAt.toISOString() } : null;
}
