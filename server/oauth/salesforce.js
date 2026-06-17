/**
 * Salesforce OAuth Web Server Flow — route placeholders.
 *
 * These routes exist so the front-end can probe the endpoint and receive a
 * clear, machine-readable "not yet implemented" response instead of a 404.
 * They also act as the correct integration points when the full OAuth flow is
 * added in a later phase:
 *
 *   GET  /api/oauth/salesforce/start      — redirect user to SF authorization page
 *   GET  /api/oauth/salesforce/callback   — receive authorization code, swap for tokens
 *   GET  /api/oauth/salesforce/status     — return current session (or no-session) state
 *   POST /api/oauth/salesforce/disconnect — revoke tokens and clear session
 *
 * Implementation plan (Phase N):
 *   1. Register a Connected App in the target Salesforce org.
 *   2. Store CLIENT_ID, CLIENT_SECRET, REDIRECT_URI in .env.
 *   3. Replace the stubs below with real OAuth 2.0 Web Server Flow calls
 *      (jsforce or direct HTTPS fetch to login.salesforce.com/services/oauth2/*).
 *   4. Store tokens in a server-side session (express-session + a session store).
 *   5. Expose the authenticated access_token to retrieve.js so it can pass
 *      Authorization: Bearer <token> instead of using the sf CLI.
 *
 * Do NOT change the existing /api/orgs, /api/retrieve, /api/login routes —
 * those use the sf CLI and remain the primary connection method.
 */

import { Router } from "express";

const router = Router();

/** Shared "not yet implemented" payload. */
function notReady(res) {
  return res.status(501).json({
    implemented: false,
    message:
      "Salesforce OAuth Web Server Flow is planned but not enabled yet. " +
      "Use the Salesforce CLI connection mode (Metadata Upload or Retrieve from Org).",
    roadmap: "Phase N — OAuth Web Login",
    docs: "https://help.salesforce.com/s/articleView?id=sf.remoteaccess_oauth_web_server_flow.htm",
  });
}

/**
 * GET /api/oauth/salesforce/start
 *
 * In the final implementation this will build the SF authorization URL
 * (response_type=code, client_id, redirect_uri, scope) and redirect the
 * browser there.  For now it returns 501.
 */
router.get("/start", (_req, res) => notReady(res));

/**
 * GET /api/oauth/salesforce/callback
 *
 * Salesforce redirects here with ?code=<auth_code>&state=<state>.
 * In the final implementation this exchanges the code for access + refresh
 * tokens and stores them in the session.  For now it returns 501.
 */
router.get("/callback", (_req, res) => notReady(res));

/**
 * GET /api/oauth/salesforce/status
 *
 * Returns the current OAuth session state so the UI knows whether a web-login
 * session is active.  Returns 501 until implemented.
 *
 * Final shape (when implemented):
 *   { active: true,  username: "user@example.com", instanceUrl: "https://...", expiresAt: "ISO" }
 *   { active: false, reason: "no session" }
 */
router.get("/status", (_req, res) => notReady(res));

/**
 * POST /api/oauth/salesforce/disconnect
 *
 * Revokes the OAuth token with Salesforce's /services/oauth2/revoke endpoint
 * and clears the local session.  Returns 501 until implemented.
 */
router.post("/disconnect", (_req, res) => notReady(res));

export default router;
