"use server";

import { defineAction } from "@/lib/access/define-action";

import { issueCertificateDefinition, revokeCertificateDefinition } from "./certificates";
import { changeEnrolmentDefinition, recordCheckInDefinition, reviewSubmissionDefinition, submitEvaluationDefinition, submitWorkDefinition } from "./delivery";
import { acceptOfferDefinition, applyDefinition, moveApplicationDefinition, withdrawDefinition } from "./intern-applications";
import { submissionFileLinkDefinition } from "./submission-files";
import { closeReportDefinition, postMessageDefinition, rateInternDefinition, rateProgrammeDefinition, reportMessageDefinition } from "./messages";
import {
  acceptSafeguardingDefinition,
  addPartnerMemberDefinition,
  cancelProgrammeDefinition,
  completeProgrammeDefinition,
  publishProgrammeDefinition,
  registerPartnerDefinition,
  reviewPartnerDefinition,
  saveProgrammeDefinition,
  submitProgrammeDefinition,
} from "./programmes";

/** VINT-01 to VINT-12. Every action goes through the shared access check (RBAC-01). */
export const registerPartner = defineAction(registerPartnerDefinition);
export const reviewPartner = defineAction(reviewPartnerDefinition);
export const addPartnerMember = defineAction(addPartnerMemberDefinition);
export const acceptSafeguarding = defineAction(acceptSafeguardingDefinition);
export const saveProgramme = defineAction(saveProgrammeDefinition);
export const submitProgramme = defineAction(submitProgrammeDefinition);
export const publishProgramme = defineAction(publishProgrammeDefinition);
export const cancelProgramme = defineAction(cancelProgrammeDefinition);
export const completeProgramme = defineAction(completeProgrammeDefinition);
export const applyForInternship = defineAction(applyDefinition);
export const withdrawApplication = defineAction(withdrawDefinition);
export const moveApplication = defineAction(moveApplicationDefinition);
export const acceptOffer = defineAction(acceptOfferDefinition);
export const submitWork = defineAction(submitWorkDefinition);
export const reviewSubmission = defineAction(reviewSubmissionDefinition);
export const recordCheckIn = defineAction(recordCheckInDefinition);
export const submitEvaluation = defineAction(submitEvaluationDefinition);
export const changeEnrolment = defineAction(changeEnrolmentDefinition);
export const issueCertificate = defineAction(issueCertificateDefinition);
export const revokeCertificate = defineAction(revokeCertificateDefinition);
export const postMessage = defineAction(postMessageDefinition);
export const reportMessage = defineAction(reportMessageDefinition);
export const closeReport = defineAction(closeReportDefinition);
export const rateProgramme = defineAction(rateProgrammeDefinition);
export const rateIntern = defineAction(rateInternDefinition);
export const getSubmissionFileLink = defineAction(submissionFileLinkDefinition);
