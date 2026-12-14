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

import { applyCatalogueImportDefinition } from "./catalogue-import";

/** Catalogue import: apply a confirmed preview, a few chunks per call (Admin and Super Admin only). */
export const applyCatalogueImport = defineAction(applyCatalogueImportDefinition);

/** UNI-01 to UNI-05. Every action goes through the shared access check (RBAC-01). */
export const searchUniversities = defineAction(searchDefinition);
export const explainUniversityResults = defineAction(explainDefinition);
export const addFavourite = defineAction(addFavouriteDefinition);
export const removeFavourite = defineAction(removeFavouriteDefinition);
export const saveShortlistItem = defineAction(saveShortlistItemDefinition);
export const removeShortlistItem = defineAction(removeShortlistItemDefinition);
export const saveUniversity = defineAction(saveUniversityDefinition);
export const saveCourse = defineAction(saveCourseDefinition);
