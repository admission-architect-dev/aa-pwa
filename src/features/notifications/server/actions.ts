"use server";

import { defineAction } from "@/lib/access/define-action";

import {
  markAllReadDefinition,
  markNotificationReadDefinition,
  retryDeliveryDefinition,
  updatePreferencesDefinition,
} from "./notification-center";
import { subscribeDefinition, unsubscribeDefinition } from "./push";

/** NOTIF-01 and NOTIF-03. Every action goes through the shared access check (RBAC-01). */
export const markNotificationRead = defineAction(markNotificationReadDefinition);
export const markAllNotificationsRead = defineAction(markAllReadDefinition);
export const updateNotificationPreferences = defineAction(updatePreferencesDefinition);
export const retryDelivery = defineAction(retryDeliveryDefinition);
/** NOTIF-02 */
export const subscribePush = defineAction(subscribeDefinition);
export const unsubscribePush = defineAction(unsubscribeDefinition);
