"use server";

import { defineAction } from "@/lib/access/define-action";

import {
  bookSessionDefinition,
  cancelBookingDefinition,
  confirmFreeBookingDefinition,
  markOutcomeDefinition,
  mentorCancelBookingDefinition,
  rateBookingDefinition,
  refundMentorCancelledDefinition,
  rescheduleBookingDefinition,
} from "./booking-flow";
import { saveNoteDefinition } from "./booking-notes";
import { joinCallDefinition } from "./booking-video";
import {
  addTimeOffDefinition,
  createSessionTypeDefinition,
  removeTimeOffDefinition,
  setMentorListedDefinition,
  setSessionTypeActiveDefinition,
  updateMentorProfileDefinition,
} from "./mentors";

/** BOOK-01 to BOOK-08. Every action goes through the shared access check (RBAC-01). */
export const bookSession = defineAction(bookSessionDefinition);
export const cancelBooking = defineAction(cancelBookingDefinition);
export const rescheduleBooking = defineAction(rescheduleBookingDefinition);
export const confirmFreeBooking = defineAction(confirmFreeBookingDefinition);
export const mentorCancelBooking = defineAction(mentorCancelBookingDefinition);
export const refundMentorCancelled = defineAction(refundMentorCancelledDefinition);
export const markBookingOutcome = defineAction(markOutcomeDefinition);
export const rateBooking = defineAction(rateBookingDefinition);
export const saveBookingNote = defineAction(saveNoteDefinition);
export const joinCall = defineAction(joinCallDefinition);
export const updateMentorProfile = defineAction(updateMentorProfileDefinition);
export const addTimeOff = defineAction(addTimeOffDefinition);
export const removeTimeOff = defineAction(removeTimeOffDefinition);
export const setMentorListed = defineAction(setMentorListedDefinition);
export const createSessionType = defineAction(createSessionTypeDefinition);
export const setSessionTypeActive = defineAction(setSessionTypeActiveDefinition);
