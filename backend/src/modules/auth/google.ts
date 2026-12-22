import { randomBytes } from "node:crypto";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { env } from "../../config/env.js";

// "Continue with Google" uses the normal OAuth code flow, with PKCE and a
// random `state` so a login started on another site can't be slipped in.
// Google sends the person back through the website's own /api path (the Vercel
// rewrite), so the login cookie we set is first-party.

export const isGoogleConfigured = () => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

// Must match an "Authorized redirect URI" in Google Cloud Console exactly.
export const googleRedirectUri = () => `${env.CLIENT_ORIGIN}/api/auth/google/callback`;

const makeClient = () =>
  new OAuth2Client({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: googleRedirectUri(),
  });

export type GoogleStart = { url: string; state: string; codeVerifier: string };

export const startGoogleLogin = async (): Promise<GoogleStart> => {
  const client = makeClient();
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  const state = randomBytes(16).toString("base64url");

  const url = client.generateAuthUrl({
    scope: ["openid", "email", "profile"],
    state,
    code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256,
    // let people pick an account instead of silently using the last one
    prompt: "select_account",
  });
  return { url, state, codeVerifier };
};

export type GoogleProfile = { googleId: string; email: string; name: string | null };

// Swap the one-time code for Google's ID token and check that token's signature.
export const finishGoogleLogin = async (code: string, codeVerifier: string): Promise<GoogleProfile> => {
  const client = makeClient();
  const { tokens } = await client.getToken({ code, codeVerifier });
  if (!tokens.id_token) throw new Error("Google sent no ID token");

  const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: env.GOOGLE_CLIENT_ID });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email || !payload.email_verified) {
    throw new Error("Google account has no verified email");
  }
  return { googleId: payload.sub, email: payload.email.toLowerCase(), name: payload.name ?? null };
};
