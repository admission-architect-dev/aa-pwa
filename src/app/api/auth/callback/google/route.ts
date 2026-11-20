import { googleCallbackDefinition } from "@/features/auth/server/google-flows";
import { defineRoute } from "@/lib/access/define-route";

/**
 * AUTH-04: Google redirects here after sign-in. Only this path of Better Auth is
 * exposed over HTTP; everything else goes through our Server Actions.
 */
export const GET = defineRoute({ ...googleCallbackDefinition, source: "query", respond: "response", failureRedirectPath: "/login" });
