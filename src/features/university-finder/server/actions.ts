"use server";

import { defineAction } from "@/lib/access/define-action";

import {
  addFavouriteDefinition,
  explainDefinition,
  removeFavouriteDefinition,
  removeShortlistItemDefinition,
  saveCourseDefinition,
  saveShortlistItemDefinition,
  saveUniversityDefinition,
  searchDefinition,
} from "./universities";

import { applyCatalogueImportDefinition, prepareCataloguePreviewDefinition, startCatalogueUploadDefinition } from "./catalogue-import";
import { previewVisibilityDefinition, startVisibilityDefinition, stepVisibilityDefinition } from "./catalogue-visibility";
import { getFinderQuizDefinition, saveFinderQuizDefinition, studentFinderQuizDefinition } from "./finder-quiz";
import { rightFitDefinition } from "./right-fit";
import { costGuideDefinition } from "./cost-guide";

/** Catalogue import (Admin and Super Admin only, R140): announce the file, then its parts go to the parts route. */
export const startCatalogueUpload = defineAction(startCatalogueUploadDefinition);
/** Builds the preview a step at a time; call until it reports the preview. */
export const prepareCataloguePreview = defineAction(prepareCataloguePreviewDefinition);
/** Applies a confirmed preview, a few chunks per call. */
export const applyCatalogueImport = defineAction(applyCatalogueImportDefinition);

/** Bulk "show to students" (Admin and Super Admin only): count first, then start and step until done. */
export const previewCatalogueVisibility = defineAction(previewVisibilityDefinition);
export const startCatalogueVisibility = defineAction(startVisibilityDefinition);
export const stepCatalogueVisibility = defineAction(stepVisibilityDefinition);

/** UNI-01 to UNI-05. Every action goes through the shared access check (RBAC-01). */
export const searchUniversities = defineAction(searchDefinition);
export const explainUniversityResults = defineAction(explainDefinition);
export const addFavourite = defineAction(addFavouriteDefinition);
export const removeFavourite = defineAction(removeFavouriteDefinition);
export const saveShortlistItem = defineAction(saveShortlistItemDefinition);
export const removeShortlistItem = defineAction(removeShortlistItemDefinition);
export const saveUniversity = defineAction(saveUniversityDefinition);
export const saveCourse = defineAction(saveCourseDefinition);

/** "Find my right fit" quiz: the student's own answers (save also handles "Edit my answers"). */
export const getFinderQuiz = defineAction(getFinderQuizDefinition);
export const saveFinderQuiz = defineAction(saveFinderQuizDefinition);
/** Staff and the assigned mentor: a student's quiz answers. */
export const getStudentFinderQuiz = defineAction(studentFinderQuizDefinition);
/** "Find my right fit" results from the saved answers: rated and "Can't rate yet" groups with counts. */
export const getRightFitResults = defineAction(rightFitDefinition);
/** Typical yearly tuition per country, for the quiz's "Don't know" budget answer. */
export const getCostGuide = defineAction(costGuideDefinition);
