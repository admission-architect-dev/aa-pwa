import "server-only";

import { type GoogleOptions, verifyGoogleIdToken } from "better-auth/social-providers";

import { type AppEnvConfig, studentSignUpOpen } from "@/config/env";

/** Must match the redirect URI registered on the Google OAuth client. */
export const GOOGLE_REDIRECT_PATH = "/api/auth/callback/google";

/**
 * Better Auth's Google provider settings, or null when Google sign-in is off.
 *
 * AUTH-04: in the redirect flow Better Auth only *decodes* the ID token it gets
 * back from Google. We verify it instead: Google's signature, our client as the
 * audience, Google as the issuer, and not expired. SRD 3.3 step 3: only emails
 * Google has verified are accepted.
 */
export function googleProviderOptions(env: AppEnvConfig): GoogleOptions | null {
  const { googleClientId: clientId, googleClientSecret: clientSecret } = env;
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    redirectURI: `${env.appUrl}${GOOGLE_REDIRECT_PATH}`,
    prompt: "select_account",
    // Waitlist-only launch: existing accounts still sign in; unknown Google emails get
    // ?error=signup_disabled instead of a new account.
    disableImplicitSignUp: !studentSignUpOpen(env),
    getUserInfo: async (tokens) => {
      if (!tokens.idToken) return null;
      const claims = await verifyGoogleIdToken({ token: tokens.idToken, audience: clientId });
      if (!claims || claims.email_verified !== true) return null;
      const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
      const sub = typeof claims.sub === "string" ? claims.sub : "";
      if (!email || !sub) return null;
      const name = typeof claims.name === "string" && claims.name.trim() ? claims.name.trim() : email.split("@")[0];
      const picture = typeof claims.picture === "string" ? claims.picture : undefined;
      return {
        user: { email, name, image: picture, emailVerified: true },
        data: { ...claims, sub, email, email_verified: true, name, picture } as never,
      };
    },
  };
}
