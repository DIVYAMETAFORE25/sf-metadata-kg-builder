/**
 * Stage 4 — Concept mapping engine.
 *
 * Maps each Salesforce object onto a shared ec: concept by scoring its name (and
 * standard-vs-custom signal) against the ec: class catalogue. Strong, standard
 * matches land as "mapped"; anything weaker — and every custom object — is
 * surfaced as "Needs review" with the closest suggestions, so a human confirms
 * the uncertain ones. The scoring is deterministic and explainable (no LLM yet;
 * the AI copilot is a later phase that slots in behind the same shape).
 */
import type { ParsedMetadata } from "@/lib/parser/types";
import type { DerivationStatus } from "@/lib/glossary";
import { EC_CONCEPT_CLASSES, EC_CUSTOM, conceptById } from "./ec-classes";
import type {
  ConceptCandidate,
  ConceptCoverage,
  ConceptMapping,
  ConceptMappingResult,
} from "./types";

/** Strong/standard match → "mapped"; below this → "Needs review". */
const MAPPED_THRESHOLD = 0.85;
/** Below this, we don't treat a partial hit as the chosen target. */
const SUGGEST_THRESHOLD = 0.5;

/** Normalise an object/api name to a single comparable token. */
function normalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/__(c|b|e|mdt|x|share|history|tag|feed|chntr)$/i, "") // custom suffix
    .replace(/^[a-z0-9]+__/i, "") // managed-package namespace
    .replace(/[^a-z0-9]/g, "");
}

/** Light singularisation for matching only (cases → case, companies → company). */
function singularize(token: string): string {
  if (token.endsWith("ies") && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith("ses") && token.length > 4) return token.slice(0, -2);
  if (token.endsWith("s") && token.length > 3) return token.slice(0, -1);
  return token;
}

/** Score one object name against every ec: concept; returns sorted candidates. */
function scoreObject(apiName: string, custom: boolean): ConceptCandidate[] {
  const raw = normalize(apiName);
  const tokens = new Set([raw, singularize(raw)]);

  const candidates: ConceptCandidate[] = [];
  for (const cls of EC_CONCEPT_CLASSES) {
    const targets = [normalize(cls.label), ...cls.synonyms.map(singularize), ...cls.synonyms];
    let best = 0;
    for (const t of targets) {
      const tn = singularize(t);
      for (const tok of tokens) {
        if (!tok || !tn) continue;
        if (tok === tn) {
          best = Math.max(best, custom ? 0.8 : 0.97);
        } else if (
          tn.length >= 4 &&
          tok.length >= 4 &&
          (tok.includes(tn) || tn.includes(tok))
        ) {
          best = Math.max(best, custom ? 0.58 : 0.74);
        }
      }
    }
    if (best > 0) candidates.push({ classId: cls.id, label: cls.label, score: best });
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

function mapOneObject(
  apiName: string,
  label: string,
  custom: boolean,
  sourceId: string
): ConceptMapping {
  const candidates = scoreObject(apiName, custom);
  const best = candidates[0];

  let targetClassId: string;
  let confidence: number;
  let status: ConceptMapping["status"];
  let derivation: DerivationStatus;
  let reason: string;

  if (best && best.score >= MAPPED_THRESHOLD && best.classId !== EC_CUSTOM.id) {
    targetClassId = best.classId;
    confidence = best.score;
    status = "mapped";
    derivation = custom ? "inferred" : "deterministic";
    reason = custom
      ? `Custom object name matches the “${best.label}” concept.`
      : `Standard Salesforce object maps directly to “${best.label}”.`;
  } else if (best && best.score >= SUGGEST_THRESHOLD) {
    targetClassId = best.classId;
    confidence = best.score;
    status = "review";
    derivation = "inferred";
    reason = `Name resembles “${best.label}” — please confirm.`;
  } else {
    targetClassId = EC_CUSTOM.id;
    confidence = best ? best.score : 0.2;
    status = "review";
    derivation = "inferred";
    reason = custom
      ? "Custom object with no standard concept — review or map manually."
      : "No standard concept matched — review or map manually.";
  }

  const target = conceptById(targetClassId) ?? EC_CUSTOM;
  const suggestions = candidates.filter((c) => c.classId !== targetClassId).slice(0, 3);

  return {
    sourceId,
    sourceApiName: apiName,
    sourceLabel: label || apiName,
    sourceKind: "object",
    custom,
    targetClassId,
    targetLabel: target.label,
    targetDomain: target.domain,
    confidence,
    status,
    derivation,
    reason,
    suggestions,
  };
}

function coverageOf(metadata: ParsedMetadata): ConceptCoverage {
  const relationships = metadata.fields.filter(
    (f) => f.relationshipType || (f.references && f.references.length > 0)
  ).length;
  return {
    fields: metadata.fields.length,
    relationships,
    recordTypes: metadata.recordTypes.length,
    flows: metadata.flows.length,
    apexClasses: metadata.apexClasses.length,
  };
}

/** Map every object in the parsed metadata to an ec: concept. */
export function mapObjectsToConcepts(
  metadata: ParsedMetadata
): ConceptMappingResult {
  const mappings = metadata.objects
    .map((o) => mapOneObject(o.apiName, o.label ?? o.apiName, o.custom, o.id))
    .sort((a, b) => {
      // Surface "needs review" first, then by confidence ascending within group.
      if (a.status !== b.status) return a.status === "review" ? -1 : 1;
      return a.confidence - b.confidence;
    });

  const mapped = mappings.filter((m) => m.status === "mapped").length;
  const review = mappings.length - mapped;
  const conceptsUsed = new Set(mappings.map((m) => m.targetClassId)).size;

  return {
    mappings,
    coverage: coverageOf(metadata),
    stats: { total: mappings.length, mapped, review, conceptsUsed },
  };
}
