"use client";

import { useEffect } from "react";

import { refreshSession } from "@/features/auth/server/actions";

const STORAGE_KEY = "aa.session-refreshed-at";
const ONCE_A_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Keeps the session cookie's lifetime in step with the sliding database
 * session (risk R16): at most once a day, asks the server to re-send it.
 */
export function SessionRefresher() {
  useEffect(() => {
    let last = 0;
    try {
      last = Number(window.localStorage.getItem(STORAGE_KEY) ?? "0");
    } catch {
      // Storage blocked (private mode): refresh anyway, it's cheap.
    }
    if (Date.now() - last < ONCE_A_DAY_MS) return;
    void refreshSession({}).then((result) => {
      if (!result.ok) return;
      try {
        window.localStorage.setItem(STORAGE_KEY, String(Date.now()));
      } catch {
        // ignore
      }
    });
  }, []);
  return null;
}
