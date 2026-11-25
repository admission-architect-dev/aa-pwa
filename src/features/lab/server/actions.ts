"use server";

import { defineAction } from "@/lib/access/define-action";

import {
  answerPollDefinition,
  chatDefinition,
  createPollDefinition,
  endSessionDefinition,
  getModuleDefinition,
  getPracticeDefinition,
  joinSessionDefinition,
  moderateDefinition,
  roomDefinition,
  roomOpDefinition,
  saveModuleDefinition,
  savePracticeDefinition,
  saveSessionDefinition,
  setRecordingDefinition,
  startSessionDefinition,
} from "./lab";

/** LAB-01 to LAB-09. Every action goes through the shared access check (RBAC-01). */
export const saveLabModule = defineAction(saveModuleDefinition);
export const getLabModule = defineAction(getModuleDefinition);
export const saveLabSession = defineAction(saveSessionDefinition);
export const startLabSession = defineAction(startSessionDefinition);
export const endLabSession = defineAction(endSessionDefinition);
export const joinLabSession = defineAction(joinSessionDefinition);
export const readLabRoom = defineAction(roomDefinition);
export const sendLabOp = defineAction(roomOpDefinition);
export const saveLabPractice = defineAction(savePracticeDefinition);
export const getLabPractice = defineAction(getPracticeDefinition);
export const sendLabChat = defineAction(chatDefinition);
export const createLabPoll = defineAction(createPollDefinition);
export const answerLabPoll = defineAction(answerPollDefinition);
export const moderateLab = defineAction(moderateDefinition);
export const setLabRecording = defineAction(setRecordingDefinition);
