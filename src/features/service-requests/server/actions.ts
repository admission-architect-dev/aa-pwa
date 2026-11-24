"use server";

import { defineAction } from "@/lib/access/define-action";

import { acceptQuoteDefinition, addMessageDefinition, cancelOwnRequestDefinition, quoteRequestDefinition, saveServiceTypeDefinition, setRequestStatusDefinition, submitRequestDefinition } from "./services";

/** SVC-01 to SVC-04. Every action goes through the shared access check (RBAC-01). */
export const submitServiceRequest = defineAction(submitRequestDefinition);
export const acceptServiceQuote = defineAction(acceptQuoteDefinition);
export const cancelServiceRequest = defineAction(cancelOwnRequestDefinition);
export const quoteServiceRequest = defineAction(quoteRequestDefinition);
export const setServiceRequestStatus = defineAction(setRequestStatusDefinition);
export const addServiceMessage = defineAction(addMessageDefinition);
export const saveServiceType = defineAction(saveServiceTypeDefinition);
