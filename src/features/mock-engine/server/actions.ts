"use server";

import { defineAction } from "@/lib/access/define-action";

import { draftQuestionsDefinition } from "./ai-drafts";
import { audioEventDefinition, finishSectionDefinition, recordIntegrityDefinition, saveAnswerDefinition, saveAnswersBatchDefinition, startAttemptDefinition } from "./attempts";
import { createFormDefinition, createStimulusDefinition, saveQuestionDefinition, setFormStatusDefinition, setScaleDefinition, transitionQuestionDefinition } from "./authoring";
import { reviewEssayDefinition } from "./grading";
import { setPracticeTestCheckDefinition, uploadPracticeTestDefinition } from "./practice-tests";

/** MOCK-01 to MOCK-14. Every action goes through the shared access check (RBAC-01). */
export const startMockAttempt = defineAction(startAttemptDefinition);
export const saveMockAnswer = defineAction(saveAnswerDefinition);
export const saveMockAnswers = defineAction(saveAnswersBatchDefinition);
export const finishMockSection = defineAction(finishSectionDefinition);
export const reportMockAudio = defineAction(audioEventDefinition);
export const recordMockIntegrity = defineAction(recordIntegrityDefinition);
export const saveQuestion = defineAction(saveQuestionDefinition);
export const transitionQuestion = defineAction(transitionQuestionDefinition);
export const createStimulus = defineAction(createStimulusDefinition);
export const createTestForm = defineAction(createFormDefinition);
export const uploadPracticeTest = defineAction(uploadPracticeTestDefinition);
export const setPracticeTestCheck = defineAction(setPracticeTestCheckDefinition);
export const setTestFormStatus = defineAction(setFormStatusDefinition);
export const setScoreScale = defineAction(setScaleDefinition);
export const reviewEssay = defineAction(reviewEssayDefinition);
export const draftQuestionsWithAi = defineAction(draftQuestionsDefinition);
