import "server-only";

import { notify } from "@/features/notifications/server/notify";
import { consumeEntitlement } from "@/features/payments/server/entitlements";
import type { ContextHandler } from "@/features/payments/server/fulfilment";
import { op } from "@/lib/db/connect";
import { getServerDeps } from "@/lib/server-deps";

import type { BookingStatus } from "../constants/booking.constants";
import { BookingLockModel, BookingModel } from "./booking.model";

const HOLDING: BookingStatus[] = ["held", "pending_payment"];
import { confirmBooking } from "./booking-flow";

/**
 * Payments → bookings (BOOK-03, SRD 4.4 step 4). Runs inside the payment
 * transaction. A session product grants one mentor_session credit; paying for
 * a held booking uses that credit at once and confirms the booking. If the hold
 * already ran out, the credit stays with the student so they can rebook (the
 * SRD's "re-booking offer" for a late payment).
 */
export const bookingContextHandler: ContextHandler = {
  onPaid: async (order, now, session) => {
    if (order.context?.kind !== "booking") return;
    const booking = await BookingModel.findById(order.context.bookingId).session(session).lean();
    if (booking && ["held", "pending_payment"].includes(booking.status)) {
      const { entitlementId } = await consumeEntitlement(order.beneficiaryId, "mentor_session", now, session);
      await confirmBooking(booking._id, ["held", "pending_payment"], now, session, entitlementId);
      return;
    }
    await notify(
      order.beneficiaryId,
      "account.notice",
      { title: "Your payment became a session credit", message: "The time you chose was released before your payment arrived, so we've added a session credit. Book a new time from Mentorship." },
      getServerDeps(),
      session,
    );
  },
  onCancelled: async (order, now, session) => {
    if (order.context?.kind !== "booking") return;
    const bookingId = order.context.bookingId;
    const updated = await BookingModel.updateOne(
      { _id: bookingId, status: op({ $in: HOLDING }) },
      { $set: { status: "cancelled", cancelledBy: "system", cancelledAt: now, updatedAt: now } },
      { session },
    );
    if (updated.modifiedCount === 1) await BookingLockModel.deleteMany({ bookingId }, { session });
  },
  // PAY-06: a refund with revoked access cancels the session if it's still ahead.
  onRefunded: async (order, now, session) => {
    if (order.context?.kind !== "booking") return;
    const bookingId = order.context.bookingId;
    const updated = await BookingModel.updateOne(
      { _id: bookingId, status: "confirmed", startAt: op({ $gt: now }) },
      { $set: { status: "cancelled", cancelledBy: "admin", cancelledAt: now, updatedAt: now } },
      { session },
    );
    if (updated.modifiedCount === 1) await BookingLockModel.deleteMany({ bookingId }, { session });
  },
};
