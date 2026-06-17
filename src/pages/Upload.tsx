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
  Cloud,
  Server,
  Users,
  Lock,
  Globe,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import { Badge, Button, Card, ErrorNotice } from "@/components/ui";
import { usePipeline } from "@/store/PipelineContext";
import {
  listOrgs,
  retrieveFromOrg,
  loginOrg,
  type OrgInfo,
} from "@/lib/org/client";
import { vendors } from "@/lib/vendor/registry";
import type { VendorId } from "@/lib/vendor/types";
import { cn } from "@/lib/utils";

// ---- Constants ----------------------------------------------------------------

const SUPPORTED = [
  "force-app.zip bundles",
  ".object / .field / .recordType XML",
  ".flow metadata",
  "Apex .cls classes",
  ".permissionset & .profile XML",
];

type ConnectionMode = "upload" | "cli" | "oauth";
type BrowserChoice = "auto" | "chrome" | "edge" | "firefox" | "default";

// ---- Vendor icon map ----------------------------------------------------------

const VENDOR_ICONS: Record<VendorId, typeof Cloud> = {
  salesforce: Cloud,
  servicenow: Server,
  workday: Users,
};

const VENDOR_COLORS: Record<VendorId, { bg: string; ring: string; text: string }> = {
  salesforce: {
    bg: "bg-brand-50",
    ring: "ring-brand-300",
    text: "text-brand-600",
  },
  servicenow: {
    bg: "bg-gray-50",
    ring: "ring-gray-200",
    text: "text-gray-400",
  },
  workday: {
    bg: "bg-gray-50",
    ring: "ring-gray-200",
    text: "text-gray-400",
  },
};

/** Detect the browser the app is running in. */
function detectBrowser(): "chrome" | "edge" | "firefox" | null {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return "edge";
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Chrome\//.test(ua)) return "chrome";
  return null;
}

// ---- Main page ----------------------------------------------------------------

export default function UploadPage() {
  const navigate = useNavigate();
  const { status, error, parseFromFiles, parseFromMetadataFiles, metadata } =
    usePipeline();

  // Vendor + connection mode state
  const [selectedVendor, setSelectedVendor] = useState<VendorId>("salesforce");
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>("upload");

  // Upload mode state
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // CLI mode state
  const [orgs, setOrgs] = useState<OrgInfo[]>([]);
  const [selectedOrg, setSelectedOrg] = useState("");
  const [orgLoadError, setOrgLoadError] = useState<string | null>(null);
  const [orgsLoading, setOrgsLoading] = useState(true);
  const [retrieving, setRetrieving] = useState(false);
  const [retrieveError, setRetrieveError] = useState<string | null>(null);

  // Connect new org state
  const [newAlias, setNewAlias] = useState("");
  const [loginEnv, setLoginEnv] = useState<"prod" | "sandbox" | "custom">("prod");
  const [customUrl, setCustomUrl] = useState("");
  const [loginBrowser, setLoginBrowser] = useState<BrowserChoice>("auto");
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const refreshOrgs = useCallback(async (preferred?: string) => {
    setOrgsLoading(true);
    setOrgLoadError(null);
    try {
      const list = await listOrgs();
      setOrgs(list);
      const pick = preferred || (list[0] && (list[0].alias || list[0].username)) || "";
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
      const result = await loginOrg(alias, instanceUrl || undefined, browser ?? undefined);
      await refreshOrgs(result.alias || alias);
      setNewAlias("");
    } catch (e) {
      setConnectError((e as Error).message);
    } finally {
      setConnecting(false);
    }
  }, [newAlias, loginEnv, customUrl, loginBrowser, refreshOrgs]);

  const handleFiles = useCallback(
    async (files: File[]) => { await parseFromFiles(files); },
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

  const orgLabel = (o: OrgInfo) =>
    o.alias && o.username ? `${o.alias} — ${o.username}` : o.alias || o.username || "(unknown)";

  const parsing = status === "parsing";
  const selectedVendorDef = vendors.find((v) => v.id === selectedVendor);

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Metafore Pipeline"
        title="Select Data Source"
        description="Choose the platform you want to extract metadata from. Run the full pipeline — Canonical IR, ontology graph, and validation — against any supported vendor."
      />

      {/* ── Vendor selector ─────────────────────────────────────────────────── */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {vendors.map((vendor) => {
          const Icon = VENDOR_ICONS[vendor.id];
          const colors = VENDOR_COLORS[vendor.id];
          const isSelected = selectedVendor === vendor.id;
          return (
            <button
              key={vendor.id}
              onClick={() => vendor.implemented && setSelectedVendor(vendor.id)}
              disabled={!vendor.implemented}
              className={cn(
                "group relative rounded-2xl border-2 p-5 text-left transition-all",
                vendor.implemented
                  ? isSelected
                    ? "border-brand-500 bg-brand-50/60 shadow-sm"
                    : "border-gray-200 bg-white hover:border-brand-300 hover:shadow-sm cursor-pointer"
                  : "cursor-not-allowed border-gray-200 bg-gray-50 opacity-60"
              )}
            >
              {/* Selected ring */}
              {isSelected && (
                <span className="absolute right-3 top-3">
                  <CheckCircle2 size={18} className="text-brand-500" />
                </span>
              )}

              <div className={cn(
                "flex h-10 w-10 items-center justify-center rounded-xl ring-1",
                colors.bg, colors.ring
              )}>
                <Icon size={20} className={colors.text} />
              </div>

              <div className="mt-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-gray-900">
                    {vendor.label}
                  </span>
                  {vendor.implemented ? (
                    <Badge tone="success">Available</Badge>
                  ) : (
                    <Badge tone="gray">Coming soon</Badge>
                  )}
                </div>
                <p className="mt-1 text-xs text-gray-500 leading-relaxed line-clamp-2">
                  {vendor.description}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap gap-1">
                {vendor.supportedConnectionModes.map((mode) => (
                  <span
                    key={mode}
                    className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-gray-500 ring-1 ring-gray-200"
                  >
                    {mode}
                  </span>
                ))}
              </div>
            </button>
          );
        })}
      </div>

      {/* ── Coming soon panel for non-Salesforce vendors ───────────────────── */}
      {selectedVendorDef && !selectedVendorDef.implemented && (
        <Card className="p-12">
          <div className="flex flex-col items-center justify-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-100 text-gray-400 ring-1 ring-gray-200">
              <Lock size={26} />
            </div>
            <h3 className="mt-4 text-base font-semibold text-gray-900">
              {selectedVendorDef.label} — Coming soon
            </h3>
            <p className="mt-1 max-w-md text-sm text-gray-500">
              {selectedVendorDef.description}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {selectedVendorDef.supportedConnectionModes.map((mode) => (
                <Badge key={mode} tone="gray">{mode}</Badge>
              ))}
            </div>
            <p className="mt-4 text-xs text-gray-400">
              This vendor adapter is in the roadmap. Select Salesforce to start.
            </p>
          </div>
        </Card>
      )}

      {/* ── Salesforce: connection mode tabs + content ─────────────────────── */}
      {selectedVendor === "salesforce" && (
        <>
          {/* Connection mode tab bar */}
          <div className="mb-5 flex gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1 w-fit">
            {([
              { id: "upload" as const, label: "Metadata Upload", Icon: UploadCloud, available: true },
              { id: "cli" as const, label: "Salesforce CLI", Icon: ServerCog, available: true },
              { id: "oauth" as const, label: "OAuth Web Login", Icon: Globe, available: false },
            ] as const).map(({ id, label, Icon, available }) => (
              <button
                key={id}
                onClick={() => available && setConnectionMode(id)}
                disabled={!available}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-medium transition-colors",
                  connectionMode === id
                    ? "bg-white text-gray-900 shadow-xs ring-1 ring-gray-200"
                    : available
                      ? "text-gray-500 hover:text-gray-700"
                      : "cursor-not-allowed text-gray-300"
                )}
              >
                <Icon size={14} />
                {label}
                {!available && <Badge tone="gray" className="ml-1">Soon</Badge>}
              </button>
            ))}
          </div>

          {/* ── Metadata Upload tab ─────────────────────────────────────────── */}
          {connectionMode === "upload" && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <div
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  className={cn(
                    "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-16 text-center transition-colors",
                    dragging ? "border-brand-500 bg-brand-50" : "border-gray-300 bg-white"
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
                    {parsing ? "Parsing metadata…" : "Drag & drop your metadata bundle"}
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
                        {metadata.stats.durationMs} ms — {metadata.objects.length} objects,{" "}
                        {metadata.fields.length} fields.
                      </span>
                    </div>
                    <Button onClick={() => navigate("/parser")}>View results</Button>
                  </div>
                )}
              </div>

              <Card className="p-5">
                <h3 className="text-sm font-semibold text-gray-900">Supported inputs</h3>
                <ul className="mt-3 space-y-2">
                  {SUPPORTED.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-sm text-gray-600">
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand-500" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-5 rounded-xl bg-gray-50 p-4 text-xs leading-relaxed text-gray-500">
                  All parsing happens locally in your browser. No metadata is uploaded to any server.
                </div>
              </Card>
            </div>
          )}

          {/* ── Salesforce CLI tab ──────────────────────────────────────────── */}
          {connectionMode === "cli" && (
            <Card className="p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                  <ServerCog size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-gray-900">
                      Retrieve from a connected org
                    </h3>
                    <Badge tone="brand">live · 100% real</Badge>
                    <Badge tone="success">read-only · metadata only · no records</Badge>
                  </div>
                  <p className="mt-0.5 text-sm text-gray-500">
                    Pull metadata straight from a Salesforce org you've authenticated with the{" "}
                    <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">sf</code> CLI.
                    Same parser as an upload — no zip, no simulation. It only{" "}
                    <span className="font-medium text-gray-600">reads</span> config; it never writes
                    to the org.
                  </p>

                  {orgsLoading ? (
                    <div className="mt-4 flex items-center gap-2 text-sm text-gray-500">
                      <Loader2 size={16} className="animate-spin" /> Looking for connected orgs…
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
                        <Button variant="secondary" onClick={() => void refreshOrgs()}>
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
                              {orgLabel(o)}{o.isScratch ? " · scratch" : ""}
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

                  <div className="mt-5 border-t border-gray-100 pt-4">
                    <p className="text-sm font-semibold text-gray-900">Connect a new org</p>
                    <p className="mt-0.5 text-sm text-gray-500">
                      Add any Salesforce org. When you click Connect, a secure Salesforce login
                      page opens in your browser — sign in there with your Salesforce ID &amp; password.{" "}
                      <span className="text-gray-400">We never see your password.</span>
                    </p>

                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-gray-600">Org nickname</label>
                        <input
                          value={newAlias}
                          onChange={(e) => setNewAlias(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                          placeholder="e.g. my-dev-org"
                          disabled={connecting}
                          className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-xs focus:border-brand-500 focus:outline-none"
                        />
                        <p className="mt-1 text-xs text-gray-400">A short name to remember this org by.</p>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600">Environment</label>
                        <select
                          value={loginEnv}
                          onChange={(e) => setLoginEnv(e.target.value as "prod" | "sandbox" | "custom")}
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
                        <label className="block text-xs font-medium text-gray-600">My Domain login URL</label>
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
                        disabled={connecting || (loginEnv === "custom" && !customUrl.trim())}
                        className={connecting ? "[&_svg]:animate-spin" : ""}
                      >
                        {connecting ? "Opening Salesforce login…" : "Log in to Salesforce →"}
                      </Button>
                      <label className="flex items-center gap-1.5 text-xs text-gray-500">
                        open in
                        <select
                          value={loginBrowser}
                          onChange={(e) => setLoginBrowser(e.target.value as BrowserChoice)}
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
                          A Salesforce login page opened in a new window — sign in there.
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
                          <Button variant="secondary" icon={Plug} onClick={handleConnect} disabled={connecting}>
                            Try again
                          </Button>
                        }
                      />
                    )}
                  </div>
                </div>
              </div>
            </Card>
          )}

          {/* ── OAuth Web Login tab (coming soon placeholder) ───────────────── */}
          {connectionMode === "oauth" && (
            <Card className="p-12">
              <div className="flex flex-col items-center justify-center text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-50 text-gray-400 ring-1 ring-gray-200">
                  <Globe size={26} />
                </div>
                <h3 className="mt-4 text-base font-semibold text-gray-900">
                  OAuth Web Login — Coming soon
                </h3>
                <p className="mt-1 max-w-sm text-sm text-gray-500">
                  A browser-based Connected App OAuth flow that works without the Salesforce CLI.
                  Roadmap item.
                </p>
              </div>
            </Card>
          )}
        </>
      )}
    </AppLayout>
  );
}
