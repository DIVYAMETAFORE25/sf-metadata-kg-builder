/**
 * Session persistence — save / restore the parsed org across refreshes, and
 * keep a short list of recent sessions to resume.
 *
 * A "session" is the parsed metadata + its name + lightweight counts. The active
 * session is pointed to by `current`; the `recent` index lists the last few.
 */
import type { ParsedMetadata } from "@/lib/parser";
import type { RunState } from "@/lib/run/state";
import { idbGet, idbSet, idbDel, idbClear } from "./db";

export interface SessionMeta {
  id: string;
  name: string;
  savedAt: string;
  objects: number;
  fields: number;
  flows: number;
  apex: number;
}

export interface StoredSession extends SessionMeta {
  metadata: ParsedMetadata;
  bundleName: string;
  /** The migration run + approval state for this session. */
  run?: RunState;
}

const RECENT_KEY = "recent";
const CURRENT_KEY = "current";
const MAX_RECENT = 8;

const sessionKey = (id: string) => `session:${id}`;

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `s_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}

export async function listRecentSessions(): Promise<SessionMeta[]> {
  return (await idbGet<SessionMeta[]>(RECENT_KEY)) ?? [];
}

/** Save the current parsed org as a session and mark it active. */
export async function saveCurrentSession(
  metadata: ParsedMetadata,
  bundleName: string,
  run?: RunState
): Promise<SessionMeta> {
  const id = newId();
  const meta: SessionMeta = {
    id,
    name: bundleName || "Untitled org",
    savedAt: new Date().toISOString(),
    objects: metadata.objects.length,
    fields: metadata.fields.length,
    flows: metadata.flows.length,
    apex: metadata.apexClasses.length,
  };
  await idbSet(sessionKey(id), { ...meta, metadata, bundleName, run });

  const recent = await listRecentSessions();
  const next = [meta, ...recent.filter((s) => s.id !== id)];
  // Prune anything beyond the cap (also remove its full record).
  for (const stale of next.slice(MAX_RECENT)) await idbDel(sessionKey(stale.id));
  await idbSet(RECENT_KEY, next.slice(0, MAX_RECENT));
  await idbSet(CURRENT_KEY, id);
  return meta;
}

export async function getCurrentSession(): Promise<StoredSession | undefined> {
  const id = await idbGet<string>(CURRENT_KEY);
  if (!id) return undefined;
  return idbGet<StoredSession>(sessionKey(id));
}

export async function loadSession(id: string): Promise<StoredSession | undefined> {
  const s = await idbGet<StoredSession>(sessionKey(id));
  if (s) await idbSet(CURRENT_KEY, id);
  return s;
}

export async function clearCurrentSession(): Promise<void> {
  await idbDel(CURRENT_KEY);
}

/** Update only the run state of the active session (on approve / stop). */
export async function patchCurrentSessionRun(run: RunState): Promise<void> {
  const id = await idbGet<string>(CURRENT_KEY);
  if (!id) return;
  const s = await idbGet<StoredSession>(sessionKey(id));
  if (!s) return;
  await idbSet(sessionKey(id), { ...s, run });
}

/** Wipe ALL stored sessions + the current/recent pointers. */
export async function clearAllSessions(): Promise<void> {
  await idbClear();
}

/** Delete a session; returns the updated recent list. */
export async function deleteSession(id: string): Promise<SessionMeta[]> {
  await idbDel(sessionKey(id));
  const recent = (await listRecentSessions()).filter((s) => s.id !== id);
  await idbSet(RECENT_KEY, recent);
  if ((await idbGet<string>(CURRENT_KEY)) === id) await idbDel(CURRENT_KEY);
  return recent;
}
