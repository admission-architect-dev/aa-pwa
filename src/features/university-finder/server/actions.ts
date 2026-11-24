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

/** UNI-01 to UNI-05. Every action goes through the shared access check (RBAC-01). */
export const searchUniversities = defineAction(searchDefinition);
export const explainUniversityResults = defineAction(explainDefinition);
export const addFavourite = defineAction(addFavouriteDefinition);
export const removeFavourite = defineAction(removeFavouriteDefinition);
export const saveShortlistItem = defineAction(saveShortlistItemDefinition);
export const removeShortlistItem = defineAction(removeShortlistItemDefinition);
export const saveUniversity = defineAction(saveUniversityDefinition);
export const saveCourse = defineAction(saveCourseDefinition);
