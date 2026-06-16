/**
 * Frontend client for the live org-retrieval endpoints (server/retrieve.js).
 *
 * The browser can't run the `sf` CLI, so it asks our own /api routes (Vite dev
 * proxy / nginx in prod) to list authenticated orgs and to retrieve a target
 * org's metadata. The retrieved files come back as { path, content } — the exact
 * shape the Stage-1 parser already consumes — so there is no simulation: it's the
 * real org's metadata, parsed by the same pipeline as a force-app.zip upload.
 */

import type { MetadataFile } from "@/lib/parser";

export interface OrgInfo {
  alias: string | null;
  username: string | null;
  isScratch: boolean;
  connectedStatus: string | null;
}

export interface RetrieveResult {
  files: MetadataFile[];
  retrievedCount: number;
  org: string;
  types: string[];
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (body?.message) return body.message as string;
  } catch {
    /* keep fallback */
  }
  return `${fallback} (${res.status})`;
}

export interface LoginResult {
  username: string | null;
  orgId: string | null;
  alias: string | null;
}

/**
 * Authenticate a new org via the browser (server runs `sf org login web`).
 * Resolves after the user completes the login in the browser window that opens.
 */
export async function loginOrg(
  alias: string,
  instanceUrl?: string,
  browser?: "chrome" | "edge" | "firefox"
): Promise<LoginResult> {
  const res = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ alias, instanceUrl, browser }),
  });
  if (!res.ok) throw new Error(await readError(res, "Login failed"));
  return (await res.json()) as LoginResult;
}

/**
 * Authenticate an org from an SFDX auth URL (`force://...`). Works in headless /
 * Docker deployments where no browser is available — the URL is generated once
 * on a machine that has a browser.
 */
export async function loginWithAuthUrl(
  alias: string,
  authUrl: string
): Promise<LoginResult> {
  const res = await fetch("/api/login-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ alias, authUrl }),
  });
  if (!res.ok) throw new Error(await readError(res, "Auth-URL login failed"));
  return (await res.json()) as LoginResult;
}

/** List orgs the user has logged into via `sf org login`. */
export async function listOrgs(): Promise<OrgInfo[]> {
  const res = await fetch("/api/orgs");
  if (!res.ok) throw new Error(await readError(res, "Could not list orgs"));
  const data = (await res.json()) as { orgs: OrgInfo[] };
  return data.orgs ?? [];
}

/** Retrieve a target org's metadata as parser-ready files. */
export async function retrieveFromOrg(org: string): Promise<RetrieveResult> {
  const res = await fetch("/api/retrieve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ org }),
  });
  if (!res.ok) throw new Error(await readError(res, "Retrieve failed"));
  return (await res.json()) as RetrieveResult;
}
