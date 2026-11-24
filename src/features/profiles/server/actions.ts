"use server";

import { defineAction } from "@/lib/access/define-action";

import { requestDeletionDefinition, requestExportDefinition, restoreAccountDefinition } from "./privacy";
import {
  addTestScoreDefinition,
  deleteTestScoreDefinition,
  removePhotoDefinition,
  updateAcademicProfileDefinition,
  updatePersonalDetailsDefinition,
  verifyTestScoreDefinition,
} from "./profile";

/** PROF-01 to PROF-05 and AUTH-10. Every action goes through the shared access check (RBAC-01). */
export const updatePersonalDetails = defineAction(updatePersonalDetailsDefinition);
export const updateAcademicProfile = defineAction(updateAcademicProfileDefinition);
export const addTestScore = defineAction(addTestScoreDefinition);
export const deleteTestScore = defineAction(deleteTestScoreDefinition);
export const verifyTestScore = defineAction(verifyTestScoreDefinition);
export const removePhoto = defineAction(removePhotoDefinition);
export const requestDataExport = defineAction(requestExportDefinition);
export const requestAccountDeletion = defineAction(requestDeletionDefinition);
export const restoreAccount = defineAction(restoreAccountDefinition);
