import {
  createContext,
  useCallback,
  useContext,
  useEffect,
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
import {
  saveCurrentSession,
  getCurrentSession,
  loadSession,
  deleteSession,
  clearCurrentSession,
  clearAllSessions,
  patchCurrentSessionRun,
  listRecentSessions,
  type SessionMeta,
} from "@/lib/storage/sessions";
import {
  initialRun,
  approveRun as advanceRun,
  stopRun as haltRun,
  resumeRun as resumeRunHelper,
  type RunState,
} from "@/lib/run/state";

export type ParseStatus = "idle" | "parsing" | "ready" | "error";

interface PipelineState {
  status: ParseStatus;
  metadata: ParsedMetadata | null;
  error: string | null;
  bundleName: string | null;
  parseFromFiles: (files: File[]) => Promise<void>;
  parseFromMetadataFiles: (files: MetadataFile[], sourceName: string) => Promise<void>;
  reset: () => void;
  /** User-uploaded ontology that overrides the built-in Salesforce schema. */
  ontology: ParsedOntology | null;
  /** Replace (or clear) the active custom ontology. */
  setOntology: (ontology: ParsedOntology | null) => void;
  /** Recently saved sessions (persisted in IndexedDB). */
  recent: SessionMeta[];
  /** Resume a saved session by id. */
  resumeSession: (id: string) => Promise<void>;
  /** Delete a saved session. */
  removeSession: (id: string) => Promise<void>;
  /** Wipe all locally stored sessions (clear the cache). */
  clearStorage: () => Promise<void>;
  /** True when the loaded org was auto-restored from a prior session. */
  restored: boolean;
  /** The migration run + approval-gate state (null until an org is loaded). */
  run: RunState | null;
  /** Approve the current phase and advance the gate. */
  approvePhase: () => void;
  /** Stop the run. */
  stopRun: () => void;
  /** Resume a stopped run at its current gate. */
  resumeRun: () => void;
}

const PipelineContext = createContext<PipelineState | undefined>(undefined);

export function PipelineProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ParseStatus>("idle");
  const [metadata, setMetadata] = useState<ParsedMetadata | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bundleName, setBundleName] = useState<string | null>(null);
  const [ontology, setOntology] = useState<ParsedOntology | null>(null);
  const [recent, setRecent] = useState<SessionMeta[]>([]);
  const [restored, setRestored] = useState(false);
  const [run, setRun] = useState<RunState | null>(null);

  // Hydrate the last session + recent list on first mount, so a refresh keeps
  // the loaded org (and its run) instead of dropping back to an empty pipeline.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const current = await getCurrentSession();
      if (!cancelled && current?.metadata) {
        setMetadata(current.metadata);
        setBundleName(current.bundleName);
        setStatus("ready");
        setRestored(true);
        setRun(current.run ?? initialRun());
      }
      const list = await listRecentSessions();
      if (!cancelled) setRecent(list);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist run changes (approve / stop / resume) to the active session.
  useEffect(() => {
    if (run) void patchCurrentSessionRun(run);
  }, [run]);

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

      const name = isZip
        ? (single as File).name
        : `${files.length} files`;

      const result = parseMetadataFiles(metadataFiles, {
        bundleName: name,
        extractionMode: isZip ? "metadataBundle" : "looseFiles",
      });

      setMetadata(result);
      setBundleName(name);
      setStatus("ready");
      setRestored(false);
      const r = initialRun();
      setRun(r);
      void saveCurrentSession(result, name, r).then(async () =>
        setRecent(await listRecentSessions())
      );
    } catch (err) {
      setError((err as Error).message);
      setStatus("error");
    }
  }, []);

  // Parse files retrieved live from an org (already { path, content }), reusing
  // the exact same Stage-1 parser as a zip/folder upload — no simulation.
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
        setStatus("ready");
        setRestored(false);
        const r = initialRun();
        setRun(r);
        void saveCurrentSession(result, sourceName, r).then(async () =>
          setRecent(await listRecentSessions())
        );
      } catch (err) {
        setError((err as Error).message);
        setStatus("error");
      }
    },
    []
  );

  // Resume a saved session (no re-parse needed) and delete one.
  const resumeSession = useCallback(async (id: string) => {
    const s = await loadSession(id);
    if (!s?.metadata) return;
    setMetadata(s.metadata);
    setBundleName(s.bundleName);
    setStatus("ready");
    setError(null);
    setRestored(true);
    setRun(s.run ?? initialRun());
    setRecent(await listRecentSessions());
  }, []);

  const removeSession = useCallback(async (id: string) => {
    setRecent(await deleteSession(id));
  }, []);

  // Run / approval-gate actions (functional updates persist via the run effect).
  const approvePhase = useCallback(() => {
    setRun((prev) => (prev ? advanceRun(prev) : prev));
  }, []);
  const stopRun = useCallback(() => {
    setRun((prev) => (prev ? haltRun(prev) : prev));
  }, []);
  const resumeRun = useCallback(() => {
    setRun((prev) => (prev ? resumeRunHelper(prev) : prev));
  }, []);

  // Clear the cache: wipe all stored sessions; next refresh starts fresh.
  const clearStorage = useCallback(async () => {
    await clearAllSessions();
    setRecent([]);
    setRestored(false);
  }, []);

  const reset = useCallback(() => {
    setStatus("idle");
    setMetadata(null);
    setError(null);
    setBundleName(null);
    setOntology(null);
    setRestored(false);
    setRun(null);
    void clearCurrentSession();
  }, []);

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
      recent,
      resumeSession,
      removeSession,
      clearStorage,
      restored,
      run,
      approvePhase,
      stopRun,
      resumeRun,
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
      recent,
      resumeSession,
      removeSession,
      clearStorage,
      restored,
      run,
      approvePhase,
      stopRun,
      resumeRun,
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
