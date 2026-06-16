/**
 * Real Salesforce org -> metadata retrieval, server-side.
 *
 * Shells out to the authenticated `sf` CLI (no simulation): lists the orgs the
 * user has logged into, and retrieves a target org's metadata into a temp SFDX
 * project, then returns the raw files ({ path, content }) to the frontend so the
 * SAME Stage-1 parser runs on them — identical to uploading a force-app.zip,
 * but pulled live and complete from the org.
 *
 * Requires: the `sf` CLI installed and `sf org login web --alias <x>` done once.
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const API_VERSION = "62.0";

// Metadata types pulled by default. CustomObject (source format) decomposes into
// objects/<Obj>/fields, recordTypes, etc. The parser ignores types it can't read.
const DEFAULT_TYPES = [
  "CustomObject",
  "ApexClass",
  "ApexTrigger",
  "Flow",
  "PermissionSet",
  "Profile",
];

// Mirror the parser's load.ts RELEVANT list so we only return files it can read.
const RELEVANT = [
  ".object-meta.xml",
  ".object",
  ".field-meta.xml",
  ".recordtype-meta.xml",
  ".flow-meta.xml",
  ".flow",
  ".cls",
  ".cls-meta.xml",
  ".permissionset-meta.xml",
  ".permissionset",
  ".profile-meta.xml",
  ".profile",
];

function isRelevant(name) {
  const p = name.toLowerCase();
  return RELEVANT.some((s) => p.endsWith(s));
}

/** Run an `sf` command and capture stdout/stderr. Resolves with {code,out,err}. */
function runSf(args, { cwd, timeout = 240000 } = {}) {
  return new Promise((resolve, reject) => {
    // shell:true so Windows resolves `sf.cmd`; windowsHide avoids popups.
    const child = spawn("sf", args, { cwd, shell: true, windowsHide: true });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`sf command timed out after ${timeout / 1000}s`));
    }, timeout);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) =>
      reject(
        new Error(
          e.code === "ENOENT"
            ? "Salesforce CLI (`sf`) not found on the server. Install it: npm i -g @salesforce/cli"
            : e.message
        )
      )
    );
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, out, err });
    });
  });
}

/**
 * Authenticate a new org via the browser OAuth flow (`sf org login web`).
 * Runs on the local machine, so it opens the user's default browser; resolves
 * once the login completes. instanceUrl lets the caller target a sandbox.
 */
export async function loginOrg({ alias, instanceUrl, browser } = {}) {
  const args = ["org", "login", "web", "--json"];
  if (alias) args.push("--alias", alias);
  if (instanceUrl) args.push("--instance-url", instanceUrl);
  // Open the login in a specific browser (so it can match the app's browser),
  // not just the system default. CLI supports chrome|edge|firefox.
  if (["chrome", "edge", "firefox"].includes(browser)) {
    args.push("--browser", browser);
  }
  const { code, out, err } = await runSf(args, { timeout: 300000 });
  if (code !== 0) {
    throw new Error(friendlyError(extractSfError(out, err, "Login failed.")));
  }
  let result = {};
  try {
    result = JSON.parse(out).result || {};
  } catch {
    /* non-JSON success */
  }
  return {
    username: result.username || null,
    orgId: result.orgId || null,
    alias: alias || result.alias || null,
  };
}

/**
 * Authenticate an org from an SFDX auth URL (`force://...`) — the headless /
 * Docker-friendly path, since browser OAuth can't run inside a container.
 * Generate the URL once on a machine with a browser:
 *   sf org login web --alias myorg
 *   sf org display --target-org myorg --verbose --json   (copy "sfdxAuthUrl")
 */
export async function loginWithAuthUrl({ alias, authUrl } = {}) {
  const url = (authUrl || "").trim();
  if (!url.startsWith("force://")) {
    throw new Error(
      "That doesn't look like a Salesforce auth URL — it should start with “force://”. " +
        "Generate one on a machine with a browser: run `sf org login web`, then " +
        "`sf org display --target-org <alias> --verbose --json` and copy the sfdxAuthUrl."
    );
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mf-authurl-"));
  const file = path.join(dir, "authurl.txt");
  try {
    await fs.writeFile(file, url, "utf8");
    const args = ["org", "login", "sfdx-url", "--sfdx-url-file", file, "--json"];
    if (alias) args.push("--alias", alias);
    const { code, out, err } = await runSf(args, { timeout: 120000 });
    if (code !== 0) {
      throw new Error(
        friendlyError(extractSfError(out, err, "Auth-URL login failed."))
      );
    }
    let result = {};
    try {
      result = JSON.parse(out).result || {};
    } catch {
      /* non-JSON success */
    }
    return {
      username: result.username || null,
      orgId: result.orgId || null,
      alias: alias || result.alias || null,
    };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** List the orgs the user has authenticated via the sf CLI. */
export async function listOrgs() {
  const { code, out, err } = await runSf(["org", "list", "--json"], {
    timeout: 60000,
  });
  if (code !== 0) throw new Error(friendlyError(extractSfError(out, err, "`sf org list` failed.")));

  let data;
  try {
    data = JSON.parse(out);
  } catch {
    throw new Error("Could not parse `sf org list` output.");
  }
  const r = data.result || {};
  const buckets = Array.isArray(r)
    ? r
    : [
        ...(r.nonScratchOrgs || []),
        ...(r.scratchOrgs || []),
        ...(r.sandboxes || []),
        ...(r.devHubs || []),
        ...(r.other || []),
      ];
  const scratchSet = new Set((r.scratchOrgs || []).map((o) => o.username));
  const seen = new Set();
  const orgs = [];
  for (const o of buckets) {
    const username = o.username || o.alias;
    if (!username || seen.has(username)) continue;
    seen.add(username);
    orgs.push({
      alias: o.alias || null,
      username: o.username || null,
      isScratch: Boolean(o.isScratch) || scratchSet.has(o.username),
      connectedStatus: o.connectedStatus || o.status || null,
    });
  }
  return orgs;
}

/**
 * Pull the most useful text out of an `sf --json` failure. Handles the case
 * where `message` is empty but `name`/`errorCode` (e.g. ERROR_HTTP_404) carry it,
 * so we never surface the raw JSON stack to the user.
 */
function extractSfError(out, err, fallback) {
  let msg = "";
  try {
    const j = JSON.parse(out);
    const rm = j.result && j.result.messages;
    msg =
      j.message ||
      j.name ||
      j.errorCode ||
      (Array.isArray(rm)
        ? rm.map((m) => m.problem || m.message || m).join("; ")
        : typeof rm === "string"
          ? rm
          : "");
  } catch {
    /* not JSON */
  }
  return (msg || err || out || fallback || "").toString().trim() || fallback;
}

/**
 * Turn a raw Salesforce/CLI error into a clear, actionable message — most
 * importantly the Metadata-API permission wall a restricted user hits.
 */
function friendlyError(raw) {
  const msg = String(raw || "");
  if (/INSUFFICIENT_ACCESS|ModifyMetadata|ModifyAllData|Metadata API/i.test(msg)) {
    return (
      "This Salesforce user can't access the Metadata API, so metadata can't be read. " +
      "Ask an admin to grant a permission set with “Modify Metadata Through Metadata API Functions” " +
      "and “API Enabled” (metadata only — no records). Then reconnect and retry."
    );
  }
  if (/invalid_grant|expired authorization code|invalid sfdx auth url|RefreshTokenAuthError/i.test(msg)) {
    return (
      "That auth URL was rejected — it may be expired, revoked, or malformed. " +
      "Regenerate it on the host: `sf org login web`, then " +
      "`sf org display --target-org <alias> --verbose --json` and copy the fresh sfdxAuthUrl."
    );
  }
  if (/No\s+default\s+environment|No\s+authorization\s+information|expired access\/refresh token/i.test(msg)) {
    return "That org's session is missing or expired. Reconnect it from “Connect a new org”, then retry.";
  }
  if (/ENOENT|not found|command not found|not recognized/i.test(msg)) {
    return (
      "Salesforce CLI (`sf`) isn't installed (or not on PATH) on the machine running the API server. " +
      "Install it there — `npm i -g @salesforce/cli` — then restart the server. " +
      "(In Docker, the sf CLI must be added to the server image.)"
    );
  }
  if (/ERROR_HTTP_404|HTTP[_ ]?404|\b404\b/i.test(msg)) {
    return (
      "Salesforce returned 404 from the Metadata API for this org. This is usually a stale " +
      "instance URL or an API-version mismatch. Reconnect the org via “Connect a new org” " +
      "(it refreshes the instance URL) and retry. If it persists, check the org's My Domain and API access."
    );
  }
  if (/ERROR_HTTP_5\d\d|HTTP[_ ]?5\d\d/i.test(msg)) {
    return "Salesforce's Metadata API returned a server error (5xx) — usually transient. Wait a moment and retry.";
  }
  return msg.slice(0, 600);
}

/** Recursively read parser-relevant metadata files under `root`. */
async function readMetadataFiles(root) {
  const out = [];
  async function walk(dir) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (isRelevant(e.name)) {
        const content = await fs.readFile(full, "utf8");
        out.push({ path: path.relative(root, full).replace(/\\/g, "/"), content });
      }
    }
  }
  await walk(root);
  return out;
}

/** Retrieve a target org's metadata and return the raw files for the parser. */
export async function retrieveOrg({ org, metadata }) {
  const types =
    Array.isArray(metadata) && metadata.length ? metadata : DEFAULT_TYPES;
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "mf-retrieve-"));
  try {
    // Minimal SFDX project so `sf project retrieve start` has a home.
    await fs.writeFile(
      path.join(tmp, "sfdx-project.json"),
      JSON.stringify(
        {
          packageDirectories: [{ path: "force-app", default: true }],
          name: "retrieve",
          sourceApiVersion: API_VERSION,
        },
        null,
        2
      )
    );
    // The package directory must exist before `retrieve start` runs.
    await fs.mkdir(path.join(tmp, "force-app"), { recursive: true });

    const args = ["project", "retrieve", "start", "--target-org", org, "--json"];
    for (const t of types) args.push("--metadata", t);

    const { code, out, err } = await runSf(args, { cwd: tmp, timeout: 240000 });
    if (code !== 0) {
      throw new Error(friendlyError(extractSfError(out, err, "Retrieve failed.")));
    }

    const files = await readMetadataFiles(tmp);
    return { files, retrievedCount: files.length, org, types };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}
