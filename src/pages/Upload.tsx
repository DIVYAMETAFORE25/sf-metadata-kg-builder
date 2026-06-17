import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  UploadCloud,
  FileArchive,
  FolderOpen,
  Loader2,
  CheckCircle2,
  ServerCog,
  DownloadCloud,
  Plug,
  KeyRound,
  History,
  RotateCcw,
  Trash2,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import {
  Badge,
  Button,
  Card,
  ErrorNotice,
  SectionHeading,
  SegmentedControl,
} from "@/components/ui";
import { usePipeline } from "@/store/PipelineContext";
import {
  listOrgs,
  retrieveFromOrg,
  loginOrg,
  loginWithAuthUrl,
  type OrgInfo,
} from "@/lib/org/client";
import { cn } from "@/lib/utils";

const SUPPORTED = [
  "force-app.zip bundles",
  ".object / .field / .recordType XML",
  ".flow metadata",
  "Apex .cls classes",
  ".permissionset & .profile XML",
];

type BrowserChoice = "auto" | "chrome" | "edge" | "firefox" | "default";

/** Detect the browser the app is running in (so login can open in the same one). */
function detectBrowser(): "chrome" | "edge" | "firefox" | null {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return "edge";
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Chrome\//.test(ua)) return "chrome";
  return null;
}

export default function UploadPage() {
  const navigate = useNavigate();
  const {
    status,
    error,
    parseFromFiles,
    parseFromMetadataFiles,
    metadata,
    recent,
    resumeSession,
    removeSession,
    clearStorage,
    restored,
  } = usePipeline();
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // --- Live org retrieval state ---
  const [orgs, setOrgs] = useState<OrgInfo[]>([]);
  const [selectedOrg, setSelectedOrg] = useState("");
  const [orgLoadError, setOrgLoadError] = useState<string | null>(null);
  const [orgsLoading, setOrgsLoading] = useState(true);
  const [retrieving, setRetrieving] = useState(false);
  const [retrieveError, setRetrieveError] = useState<string | null>(null);
  // --- Connect-a-new-org state ---
  const [newAlias, setNewAlias] = useState("");
  const [loginEnv, setLoginEnv] = useState<"prod" | "sandbox" | "custom">("prod");
  const [customUrl, setCustomUrl] = useState("");
  const [loginBrowser, setLoginBrowser] = useState<BrowserChoice>("auto");
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  // --- Connect via auth URL (headless / Docker) state ---
  const [authAlias, setAuthAlias] = useState("");
  const [authUrl, setAuthUrl] = useState("");
  const [authConnecting, setAuthConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  // --- Which connection method panel is shown (presentation only) ---
  const [connectMethod, setConnectMethod] = useState<
    "retrieve" | "login" | "authUrl"
  >("retrieve");

  const refreshOrgs = useCallback(async (preferred?: string) => {
    setOrgsLoading(true);
    setOrgLoadError(null);
    try {
      const list = await listOrgs();
      setOrgs(list);
      const pick =
        preferred || (list[0] && (list[0].alias || list[0].username)) || "";
      if (pick) setSelectedOrg(pick);
    } catch (e) {
      setOrgLoadError((e as Error).message);
    } finally {
      setOrgsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshOrgs();
  }, [refreshOrgs]);

  const handleRetrieve = useCallback(async () => {
    if (!selectedOrg) return;
    setRetrieving(true);
    setRetrieveError(null);
    try {
      const { files } = await retrieveFromOrg(selectedOrg);
      await parseFromMetadataFiles(files, `org: ${selectedOrg}`);
    } catch (e) {
      setRetrieveError((e as Error).message);
    } finally {
      setRetrieving(false);
    }
  }, [selectedOrg, parseFromMetadataFiles]);

  const handleConnect = useCallback(async () => {
    setConnecting(true);
    setConnectError(null);
    try {
      const alias = newAlias.trim() || "myorg";
      const instanceUrl =
        loginEnv === "sandbox"
          ? "https://test.salesforce.com"
          : loginEnv === "custom"
            ? customUrl.trim()
            : undefined;
      const browser =
        loginBrowser === "auto"
          ? detectBrowser()
          : loginBrowser === "default"
            ? null
            : loginBrowser;
      const result = await loginOrg(
        alias,
        instanceUrl || undefined,
        browser ?? undefined
      );
      await refreshOrgs(result.alias || alias);
      setNewAlias("");
    } catch (e) {
      setConnectError((e as Error).message);
    } finally {
      setConnecting(false);
    }
  }, [newAlias, loginEnv, customUrl, loginBrowser, refreshOrgs]);

  const handleConnectAuthUrl = useCallback(async () => {
    setAuthConnecting(true);
    setAuthError(null);
    try {
      const alias = authAlias.trim() || "myorg";
      const result = await loginWithAuthUrl(alias, authUrl);
      await refreshOrgs(result.alias || alias);
      setAuthUrl("");
    } catch (e) {
      setAuthError((e as Error).message);
    } finally {
      setAuthConnecting(false);
    }
  }, [authAlias, authUrl, refreshOrgs]);

  const orgLabel = (o: OrgInfo) =>
    o.alias && o.username
      ? `${o.alias} — ${o.username}`
      : o.alias || o.username || "(unknown)";

  const handleFiles = useCallback(
    async (files: File[]) => {
      await parseFromFiles(files);
    },
    [parseFromFiles]
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const files = Array.from(e.dataTransfer.files);
      if (files.length) void handleFiles(files);
    },
    [handleFiles]
  );

  const parsing = status === "parsing";

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Salesforce Metadata Pipeline"
        title="Upload Metadata"
        description="Upload a Salesforce source-format bundle (force-app.zip) or a folder of metadata files. Stage 1 parses the raw XML and Apex into structured artifact records."
      />

      {restored && metadata && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-success-200 bg-success-50 px-4 py-2.5 text-sm text-success-700">
          <CheckCircle2 size={16} className="shrink-0" />
          Restored your last session — {metadata.objects.length} objects,{" "}
          {metadata.fields.length} fields. (Stored locally; nothing left your machine.)
        </div>
      )}

      {recent.length > 0 && (
        <Card className="mb-5 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
              <History size={16} className="text-brand-600" /> Recent sessions
            </div>
            <button
              onClick={() => {
                if (
                  window.confirm(
                    "Clear all saved sessions from this browser? This can't be undone."
                  )
                )
                  void clearStorage();
              }}
              className="flex items-center gap-1 text-xs font-semibold text-gray-400 transition-colors hover:text-error-600"
            >
              <Trash2 size={13} /> Clear all
            </button>
          </div>
          <p className="mt-0.5 text-xs text-gray-500">
            Resume a previously loaded org — no re-upload needed (saved locally in
            your browser via IndexedDB).
          </p>
          <div className="mt-3 space-y-1.5">
            {recent.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-3 rounded-lg border border-gray-100 px-3 py-2 transition-colors hover:bg-gray-50"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-gray-800">
                    {s.name}
                  </div>
                  <div className="text-xs text-gray-400">
                    {s.objects} objects · {s.fields} fields ·{" "}
                    {new Date(s.savedAt).toLocaleString()}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  icon={RotateCcw}
                  onClick={() => void resumeSession(s.id)}
                >
                  Resume
                </Button>
                <button
                  onClick={() => void removeSession(s.id)}
                  className="text-gray-300 transition-colors hover:text-error-500"
                  title="Delete session"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-16 text-center transition-colors",
              dragging
                ? "border-brand-500 bg-brand-50"
                : "border-gray-300 bg-white"
            )}
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
              {parsing ? (
                <Loader2 size={26} className="animate-spin" />
              ) : (
                <UploadCloud size={26} />
              )}
            </div>
            <h3 className="mt-5 text-base font-semibold text-gray-900">
              {parsing
                ? "Parsing metadata…"
                : "Drag & drop your metadata bundle"}
            </h3>
            <p className="mt-1 max-w-sm text-sm text-gray-500">
              {parsing
                ? "Reading XML and Apex files and extracting structured records."
                : "Drop a .zip bundle here, or browse to select a file or folder."}
            </p>

            {!parsing && (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Button
                  icon={FileArchive}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Select .zip bundle
                </Button>
                <Button
                  variant="secondary"
                  icon={FolderOpen}
                  onClick={() => folderInputRef.current?.click()}
                >
                  Select folder
                </Button>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                if (files.length) void handleFiles(files);
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              // @ts-expect-error - non-standard but widely supported folder picker
              webkitdirectory=""
              directory=""
              multiple
              className="hidden"
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                if (files.length) void handleFiles(files);
              }}
            />
          </div>

          {error && (
            <ErrorNotice title="Could not parse the upload" message={error} />
          )}

          {status === "ready" && metadata && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-success-200 bg-success-50 px-4 py-3 text-sm">
              <div className="flex items-center gap-3 text-success-700">
                <CheckCircle2 size={18} className="shrink-0" />
                <span className="font-medium">
                  Parsed {metadata.stats.filesParsed} files in{" "}
                  {metadata.stats.durationMs} ms — {metadata.objects.length}{" "}
                  objects, {metadata.fields.length} fields.
                </span>
              </div>
              <Button onClick={() => navigate("/parser")}>View results</Button>
            </div>
          )}
        </div>

        <Card className="p-5">
          <h3 className="text-sm font-semibold text-gray-900">
            Supported inputs
          </h3>
          <ul className="mt-3 space-y-2">
            {SUPPORTED.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 text-sm text-gray-600"
              >
                <CheckCircle2
                  size={16}
                  className="mt-0.5 shrink-0 text-brand-500"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5 rounded-xl bg-gray-50 p-4 text-xs leading-relaxed text-gray-500">
            All parsing happens locally in your browser. No metadata is uploaded
            to any server.
          </div>
        </Card>
      </div>

      <Card className="mt-5 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
            <ServerCog size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-gray-900">
                Connect a Salesforce org
              </h3>
              <Badge tone="brand">live · 100% real</Badge>
              <Badge tone="success">read-only · metadata only · no records</Badge>
            </div>
            <p className="mt-0.5 text-sm text-gray-500">
              Pull metadata straight from a Salesforce org — the same parser as
              an upload, no zip, no simulation. It only{" "}
              <span className="font-medium text-gray-600">reads</span> config; it
              never writes to the org.
            </p>

            <SegmentedControl<"retrieve" | "login" | "authUrl">
              className="mt-4"
              size="sm"
              options={[
                { value: "retrieve", label: "Retrieve", icon: DownloadCloud },
                { value: "login", label: "Login", icon: Plug },
                { value: "authUrl", label: "Auth URL", icon: KeyRound },
              ]}
              value={connectMethod}
              onChange={setConnectMethod}
            />

            {connectMethod === "retrieve" && (
              <>
                {orgsLoading ? (
              <div className="mt-4 flex items-center gap-2 text-sm text-gray-500">
                <Loader2 size={16} className="animate-spin" /> Looking for
                connected orgs…
              </div>
            ) : orgLoadError ? (
              <ErrorNotice
                tone="warning"
                title="Can't list connected orgs"
                message={
                  /fetch|network|load failed/i.test(orgLoadError) ? (
                    <>
                      The API server isn't running. Start it:{" "}
                      <code className="rounded bg-white/70 px-1.5 py-0.5 font-mono text-xs">
                        cd server &amp;&amp; npm install &amp;&amp; node index.js
                      </code>
                    </>
                  ) : (
                    orgLoadError
                  )
                }
                action={
                  <Button
                    variant="secondary"
                    onClick={() => void refreshOrgs()}
                  >
                    Retry
                  </Button>
                }
              />
            ) : orgs.length === 0 ? (
              <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
                No authenticated orgs found. Connect one first:{" "}
                <code className="rounded bg-white px-1">sf org login web --alias myorg</code>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <select
                  value={selectedOrg}
                  onChange={(e) => setSelectedOrg(e.target.value)}
                  disabled={retrieving}
                  className="min-w-[280px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-xs focus:border-brand-500 focus:outline-none"
                >
                  {orgs.map((o) => {
                    const val = o.alias || o.username || "";
                    return (
                      <option key={val} value={val}>
                        {orgLabel(o)}
                        {o.isScratch ? " · scratch" : ""}
                      </option>
                    );
                  })}
                </select>
                <Button
                  icon={retrieving ? Loader2 : DownloadCloud}
                  onClick={handleRetrieve}
                  disabled={retrieving || !selectedOrg}
                  className={retrieving ? "[&_svg]:animate-spin" : ""}
                >
                  {retrieving ? "Retrieving…" : "Retrieve & parse"}
                </Button>
              </div>
            )}

            {retrieveError && (
              <ErrorNotice
                title="Couldn't retrieve from the org"
                message={retrieveError}
                action={
                  <Button
                    variant="secondary"
                    icon={DownloadCloud}
                    onClick={handleRetrieve}
                    disabled={retrieving}
                  >
                    Try again
                  </Button>
                }
              />
            )}
              </>
            )}

            {connectMethod === "login" && (
            <div className="mt-4">
              <SectionHeading
                className="mb-3"
                title="Connect a new org"
                hint="Add any Salesforce org. A secure Salesforce login page opens in your browser — sign in there with your Salesforce ID & password. We never see your password."
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-gray-600">
                    Org nickname
                  </label>
                  <input
                    value={newAlias}
                    onChange={(e) =>
                      setNewAlias(
                        e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")
                      )
                    }
                    placeholder="e.g. my-dev-org"
                    disabled={connecting}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-xs focus:border-brand-500 focus:outline-none"
                  />
                  <p className="mt-1 text-xs text-gray-400">
                    A short name to remember this org by.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600">
                    Environment
                  </label>
                  <select
                    value={loginEnv}
                    onChange={(e) =>
                      setLoginEnv(
                        e.target.value as "prod" | "sandbox" | "custom"
                      )
                    }
                    disabled={connecting}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-xs focus:border-brand-500 focus:outline-none"
                  >
                    <option value="prod">Production / Developer Edition</option>
                    <option value="sandbox">Sandbox</option>
                    <option value="custom">Custom domain (My Domain)</option>
                  </select>
                  <p className="mt-1 text-xs text-gray-400">
                    {loginEnv === "sandbox"
                      ? "Signs in at test.salesforce.com"
                      : loginEnv === "custom"
                        ? "Use your company's My Domain URL"
                        : "Signs in at login.salesforce.com"}
                  </p>
                </div>
              </div>

              {loginEnv === "custom" && (
                <div className="mt-3">
                  <label className="block text-xs font-medium text-gray-600">
                    My Domain login URL
                  </label>
                  <input
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="https://yourcompany.my.salesforce.com"
                    disabled={connecting}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-xs focus:border-brand-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button
                  icon={connecting ? Loader2 : Plug}
                  onClick={handleConnect}
                  disabled={
                    connecting || (loginEnv === "custom" && !customUrl.trim())
                  }
                  className={connecting ? "[&_svg]:animate-spin" : ""}
                >
                  {connecting
                    ? "Opening Salesforce login…"
                    : "Log in to Salesforce →"}
                </Button>
                <label className="flex items-center gap-1.5 text-xs text-gray-500">
                  open in
                  <select
                    value={loginBrowser}
                    onChange={(e) =>
                      setLoginBrowser(e.target.value as BrowserChoice)
                    }
                    disabled={connecting}
                    className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-700 focus:border-brand-500 focus:outline-none"
                  >
                    <option value="auto">this browser</option>
                    <option value="chrome">Chrome</option>
                    <option value="edge">Edge</option>
                    <option value="firefox">Firefox</option>
                    <option value="default">system default</option>
                  </select>
                </label>
                {connecting ? (
                  <span className="text-xs text-gray-500">
                    A Salesforce login page opened in a new window — sign in
                    there. This org then appears under the Retrieve tab.
                  </span>
                ) : (
                  <span className="text-xs text-gray-400">
                    Opens Salesforce's own login page — log in as any user.
                  </span>
                )}
              </div>

              {connectError && (
                <ErrorNotice
                  title="Connection failed"
                  message={connectError}
                  action={
                    <Button
                      variant="secondary"
                      icon={Plug}
                      onClick={handleConnect}
                      disabled={connecting}
                    >
                      Try again
                    </Button>
                  }
                />
              )}
            </div>
            )}

            {/* Auth-URL connect — headless / Docker (no browser in container). */}
            {connectMethod === "authUrl" && (
            <div className="mt-4">
              <SectionHeading
                className="mb-3"
                title="Connect with an auth URL"
                hint="When the app runs in a container there's no browser to log in with. Generate an auth URL once on your own machine, then paste it here."
                actions={<Badge tone="brand">works in Docker / headless</Badge>}
              />

              <details className="mt-2 text-xs text-gray-500">
                <summary className="cursor-pointer font-medium text-gray-600 hover:text-gray-800">
                  How do I get an auth URL?
                </summary>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-gray-900 px-3 py-2.5 text-[11px] leading-relaxed text-gray-100">
{`# on a machine with a browser:
sf org login web --alias myorg
sf org display --target-org myorg --verbose --json
# copy the "sfdxAuthUrl" value (starts with force://)`}
                </pre>
              </details>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr]">
                <div>
                  <label className="block text-xs font-medium text-gray-600">
                    Org nickname
                  </label>
                  <input
                    value={authAlias}
                    onChange={(e) =>
                      setAuthAlias(
                        e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")
                      )
                    }
                    placeholder="e.g. my-dev-org"
                    disabled={authConnecting}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-xs focus:border-brand-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600">
                    SFDX auth URL
                  </label>
                  <input
                    value={authUrl}
                    onChange={(e) => setAuthUrl(e.target.value)}
                    placeholder="force://PlatformCLI::5Aep...@yourorg.my.salesforce.com"
                    disabled={authConnecting}
                    spellCheck={false}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-mono text-xs text-gray-700 shadow-xs focus:border-brand-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <Button
                  icon={authConnecting ? Loader2 : KeyRound}
                  onClick={handleConnectAuthUrl}
                  disabled={authConnecting || !authUrl.trim()}
                  className={authConnecting ? "[&_svg]:animate-spin" : ""}
                >
                  {authConnecting ? "Connecting…" : "Connect with auth URL"}
                </Button>
                <span className="text-xs text-gray-400">
                  Stored securely server-side; the org then appears under the
                  Retrieve tab.
                </span>
              </div>

              {authError && (
                <ErrorNotice
                  title="Auth-URL connection failed"
                  message={authError}
                  action={
                    <Button
                      variant="secondary"
                      icon={KeyRound}
                      onClick={handleConnectAuthUrl}
                      disabled={authConnecting}
                    >
                      Try again
                    </Button>
                  }
                />
              )}
            </div>
            )}
          </div>
        </div>
      </Card>
    </AppLayout>
  );
}
