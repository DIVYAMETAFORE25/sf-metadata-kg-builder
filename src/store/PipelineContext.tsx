import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  filesFromFileList,
  filesFromZip,
  isZipFile,
  parseMetadataFiles,
  type MetadataFile,
  type ParsedMetadata,
} from "@/lib/parser";
import type { ParsedOntology } from "@/lib/ontology-import";
import type { CanonicalIR } from "@/lib/ir";
import { fromSalesforceParsed } from "@/lib/ir";
import type { OntologyGraph } from "@/lib/ontology/types";
import { fromCanonicalIR } from "@/lib/ontology";
import { toTurtle } from "@/lib/ontology";
import type { ValidationReport } from "@/lib/validation";
import { validateAll } from "@/lib/validation";

export type ParseStatus = "idle" | "parsing" | "ready" | "error";

interface PipelineState {
  // ---- Stage 1 ----------------------------------------------------------------
  status: ParseStatus;
  metadata: ParsedMetadata | null;
  error: string | null;
  bundleName: string | null;
  parseFromFiles: (files: File[]) => Promise<void>;
  parseFromMetadataFiles: (files: MetadataFile[], sourceName: string) => Promise<void>;
  reset: () => void;

  // ---- User-supplied ontology override ----------------------------------------
  /** User-uploaded ontology that overrides the built-in Salesforce schema. */
  ontology: ParsedOntology | null;
  /** Replace (or clear) the active custom ontology. */
  setOntology: (ontology: ParsedOntology | null) => void;

  // ---- Stage 2: Canonical IR --------------------------------------------------
  /** Vendor-neutral intermediate representation built from ParsedMetadata. */
  canonicalIR: CanonicalIR | null;
  setCanonicalIR: (ir: CanonicalIR | null) => void;

  // ---- Stage 5: ec: ontology triple store -------------------------------------
  /** In-browser RDF triple store built from the CanonicalIR. */
  ontologyGraph: OntologyGraph | null;
  setOntologyGraph: (graph: OntologyGraph | null) => void;

  // ---- Stage 5: Turtle serialisation ------------------------------------------
  /** Turtle serialisation of the ec: ontology — ready for download or Fuseki POST. */
  ontologyTTL: string | null;
  setOntologyTTL: (ttl: string | null) => void;

  // ---- Stage 6: Validation ----------------------------------------------------
  /** Merged IR + ontology validation report. */
  validationReport: ValidationReport | null;
  setValidationReport: (report: ValidationReport | null) => void;
}

const PipelineContext = createContext<PipelineState | undefined>(undefined);

export function PipelineProvider({ children }: { children: ReactNode }) {
  // ---- Stage 1 state ----------------------------------------------------------
  const [status, setStatus]       = useState<ParseStatus>("idle");
  const [metadata, setMetadata]   = useState<ParsedMetadata | null>(null);
  const [error, setError]         = useState<string | null>(null);
  const [bundleName, setBundleName] = useState<string | null>(null);
  const [ontology, setOntology]   = useState<ParsedOntology | null>(null);

  // ---- Stage 2+ state ---------------------------------------------------------
  const [canonicalIR, setCanonicalIR]         = useState<CanonicalIR | null>(null);
  const [ontologyGraph, setOntologyGraph]     = useState<OntologyGraph | null>(null);
  const [ontologyTTL, setOntologyTTL]         = useState<string | null>(null);
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);

  /**
   * Shared post-parse pipeline: Stage 2 → 5 → 6.
   * Called by both parseFromFiles and parseFromMetadataFiles after Stage 1
   * produces a ParsedMetadata result.
   */
  const runDownstreamPipeline = useCallback((result: ParsedMetadata) => {
    // Stage 2: Canonical IR
    const ir = fromSalesforceParsed(result);
    setCanonicalIR(ir);

    // Stage 5: ec: ontology triple store + Turtle
    const graph = fromCanonicalIR(ir);
    setOntologyGraph(graph);
    const ttl = toTurtle(graph);
    setOntologyTTL(ttl);

    // Stage 6: validation
    const report = validateAll(ir, graph);
    setValidationReport(report);
  }, []);

  // ---- Parse from user file selection / zip -----------------------------------
  const parseFromFiles = useCallback(async (files: File[]) => {
    if (!files.length) return;
    setStatus("parsing");
    setError(null);

    try {
      const single = files.length === 1 ? files[0] : null;
      const isZip = single ? isZipFile(single) : false;

      const metadataFiles = isZip
        ? await filesFromZip(single as File)
        : await filesFromFileList(files);

      if (!metadataFiles.length) {
        throw new Error(
          "No recognizable Salesforce metadata files were found in the upload."
        );
      }

      const name = isZip ? (single as File).name : `${files.length} files`;

      const result = parseMetadataFiles(metadataFiles, {
        bundleName: name,
        extractionMode: isZip ? "metadataBundle" : "looseFiles",
      });

      setMetadata(result);
      setBundleName(name);
      runDownstreamPipeline(result);
      setStatus("ready");
    } catch (err) {
      setError((err as Error).message);
      setStatus("error");
    }
  }, [runDownstreamPipeline]);

  // ---- Parse files retrieved live from an org ---------------------------------
  const parseFromMetadataFiles = useCallback(
    async (files: MetadataFile[], sourceName: string) => {
      setStatus("parsing");
      setError(null);
      try {
        if (!files.length) {
          throw new Error(
            "No recognizable Salesforce metadata was retrieved from the org."
          );
        }
        const result = parseMetadataFiles(files, {
          bundleName: sourceName,
          extractionMode: "metadataBundle",
        });

        setMetadata(result);
        setBundleName(sourceName);
        runDownstreamPipeline(result);
        setStatus("ready");
      } catch (err) {
        setError((err as Error).message);
        setStatus("error");
      }
    },
    [runDownstreamPipeline]
  );

  // ---- Reset all pipeline state -----------------------------------------------
  const reset = useCallback(() => {
    setStatus("idle");
    setMetadata(null);
    setError(null);
    setBundleName(null);
    setOntology(null);
    setCanonicalIR(null);
    setOntologyGraph(null);
    setOntologyTTL(null);
    setValidationReport(null);
  }, []);

  // ---- Stable context value ---------------------------------------------------
  const value = useMemo<PipelineState>(
    () => ({
      status,
      metadata,
      error,
      bundleName,
      parseFromFiles,
      parseFromMetadataFiles,
      reset,
      ontology,
      setOntology,
      canonicalIR,
      setCanonicalIR,
      ontologyGraph,
      setOntologyGraph,
      ontologyTTL,
      setOntologyTTL,
      validationReport,
      setValidationReport,
    }),
    [
      status,
      metadata,
      error,
      bundleName,
      parseFromFiles,
      parseFromMetadataFiles,
      reset,
      ontology,
      canonicalIR,
      ontologyGraph,
      ontologyTTL,
      validationReport,
    ]
  );

  return (
    <PipelineContext.Provider value={value}>{children}</PipelineContext.Provider>
  );
}

export function usePipeline(): PipelineState {
  const ctx = useContext(PipelineContext);
  if (!ctx) throw new Error("usePipeline must be used within a PipelineProvider");
  return ctx;
}
