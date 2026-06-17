/**
 * Frontend client for the SHACL validation endpoint. The browser serializes
 * its graph to a Phoenix graph and asks the server to run the SHACL shape
 * suite; the server holds the shapes and returns a binary verdict + findings.
 */
import type { PhoenixKnowledgeGraph, ShaclValidationResponse } from "./types";

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (body?.message) return body.message as string;
  } catch {
    /* keep fallback */
  }
  return `${fallback} (${res.status})`;
}

/** Validate a Phoenix knowledge graph against the server's SHACL shape suite. */
export async function validateShacl(
  knowledgeGraph: PhoenixKnowledgeGraph
): Promise<ShaclValidationResponse> {
  const res = await fetch("/api/verify/shacl", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ knowledgeGraph, mode: "certificate" }),
  });
  if (!res.ok) throw new Error(await readError(res, "SHACL validation failed"));
  return (await res.json()) as ShaclValidationResponse;
}
