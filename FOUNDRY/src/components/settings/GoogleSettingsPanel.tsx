import React, { useEffect, useState } from "react";
import { Zap, RefreshCw, Shield, CheckCircle2 } from "lucide-react";
import {
  googleOAuthManager,
  GoogleAccountState,
  ServiceProbeResult,
  WORKSPACE_SERVICES,
} from "../../services/google/GoogleOAuthManager";
import { googleWorkspaceService } from "../../services/google/GoogleWorkspaceService";
import {
  institutionConnectionManager,
  InstitutionConfig,
  InstitutionConnectionStatus,
} from "../../services/institution/InstitutionConnectionManager";
import { THEME } from "../../theme";
import { renderBadge } from "./settingsUi";

// Embedded "APIs & Integrations" panel — same content as the system Settings
// modal `google` tab (institution connection + Google Workspace OAuth).
export const GoogleSettingsPanel: React.FC = () => {
  const [instConfig, setInstConfig] = useState<InstitutionConfig>(() => institutionConnectionManager.getConfig());
  const [instStatus, setInstStatus] = useState<InstitutionConnectionStatus>(() => institutionConnectionManager.getStatus());
  const [isTestingInst, setIsTestingInst] = useState(false);
  const [instFeedback, setInstFeedback] = useState<string | null>(null);

  const [googleState, setGoogleState] = useState<GoogleAccountState>(() => googleOAuthManager.getState());
  const [isSigningInGoogle, setIsSigningInGoogle] = useState(false);
  const [isTestingGoogle, setIsTestingGoogle] = useState(false);
  const [googleFeedback, setGoogleFeedback] = useState<string | null>(null);
  const [googleProbes, setGoogleProbes] = useState<ServiceProbeResult[]>(() =>
    googleOAuthManager.getLastDiagnostics()
  );

  useEffect(() => {
    const unsubInst = institutionConnectionManager.subscribe(() => {
      setInstConfig(institutionConnectionManager.getConfig());
      setInstStatus(institutionConnectionManager.getStatus());
    });
    const unsubGoogle = googleOAuthManager.subscribe((g) => {
      setGoogleState(g);
      setGoogleProbes(googleOAuthManager.getLastDiagnostics());
    });
    return () => {
      unsubInst();
      unsubGoogle();
    };
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3" style={{ borderColor: THEME.borders }}>
        <div>
          <h3 className="text-sm font-semibold text-[#E8EAED]">
            APIs & Integrations & Institution Connection Manager
          </h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Configure Education Server URL, institution sync, grade synchronization, and authorized API endpoints.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={async () => {
              setIsTestingInst(true);
              setInstFeedback(null);
              const res = await institutionConnectionManager.testConnection();
              setIsTestingInst(false);
              if (res.success) {
                setInstFeedback(`Handshake successful (${res.latencyMs}ms).`);
              } else {
                setInstFeedback(`Education Server offline: ${res.error}`);
              }
            }}
            disabled={isTestingInst}
            className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#BCE5F8] text-[#0B0D0F] hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Zap size={12} />
            {isTestingInst ? "Testing..." : "Test Connection"}
          </button>
          <button
            onClick={async () => {
              setInstFeedback("Synchronizing academic records with Education Server...");
              const syncRes = await institutionConnectionManager.synchronize();
              setInstFeedback(syncRes.message);
            }}
            className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw size={12} />
            Synchronize
          </button>
        </div>
      </div>

      {/* Connection Status Banner */}
      <div
        className={`p-3.5 rounded-lg border text-xs space-y-1.5 ${
          instStatus.connectionState === "connected"
            ? "border-[#39E58C]/30 bg-[#39E58C]/8"
            : "border-[#35383C] bg-[#17191C]"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                instStatus.connectionState === "connected"
                  ? "bg-[#39E58C]"
                  : instStatus.lastTestedAt
                  ? "bg-amber-400"
                  : "bg-[#9CA3AF]"
              }`}
            />
            <span className="font-medium text-[#E8EAED]">
              {instStatus.connectionState === "connected"
                ? `Connected to ${instStatus.institutionName}`
                : instStatus.lastTestedAt
                ? `Awaiting Education Server (${instConfig.institutionName})`
                : "Education Server Connection Not Tested"}
            </span>
            {instStatus.latencyMs !== null && instStatus.connectionState === "connected" && (
              <span className="font-mono text-[11px] text-[#39E58C] tabular-nums">
                {instStatus.latencyMs}ms
              </span>
            )}
          </div>
          {renderBadge(
            instStatus.connectionState === "connected"
              ? "healthy"
              : instStatus.lastTestedAt
              ? "warning"
              : "unverified",
            instStatus.connectionState === "connected"
              ? "Connected"
              : "Awaiting Backend"
          )}
        </div>
        {instStatus.errorMessage && (
          <div className="text-[11px] text-amber-300 font-mono">{instStatus.errorMessage}</div>
        )}
        {instFeedback && (
          <div className="text-[11px] text-[#BCE5F8] font-mono">{instFeedback}</div>
        )}
      </div>

      {/* Configuration Fields */}
      <div className="p-4 rounded-lg border border-[#35383C] bg-[#17191C] space-y-4">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-[#BCE5F8]">Institution Server Configuration</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#9CA3AF] mb-1">Institution Name</label>
            <input
              type="text"
              value={instConfig.institutionName}
              onChange={(e) => {
                institutionConnectionManager.updateConfig({ institutionName: e.target.value });
              }}
              className="foundry-control w-full bg-[#222427] border border-[#35383C] rounded-lg px-3 py-2 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#9CA3AF] mb-1">Education Server Endpoint URL</label>
            <input
              type="text"
              value={instConfig.serverUrl}
              onChange={(e) => {
                institutionConnectionManager.updateConfig({ serverUrl: e.target.value });
              }}
              className="foundry-control w-full bg-[#222427] border border-[#35383C] rounded-lg px-3 py-2 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
            />
          </div>
        </div>
        <div className="flex items-center justify-between text-[11px] text-[#9CA3AF] pt-1">
          <span>Protocol: HTTPS / REST API (v1)</span>
          <span>Session: Bearer Token Authentication</span>
        </div>
      </div>

      {/* Academic Data Ownership & Boundary */}
      <div className="p-4 rounded-lg border border-[#35383C] bg-[#222427] space-y-3">
        <div className="flex items-center gap-2">
          <Shield size={14} className="text-[#39E58C]" />
          <h4 className="text-xs font-semibold text-[#E8EAED]">Academic Data Ownership & Boundary</h4>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-[#17191C] border border-[#35383C] space-y-1.5">
            <div className="font-medium text-[#BCE5F8]">Official School Records</div>
            <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
              Authoritative source is the external Education Server. Synced data is read-only, certified by educator digital signatures, and retained under institutional academic policies.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#17191C] border border-[#35383C] space-y-1.5">
            <div className="font-medium text-[#39E58C]">Personal Workspace Data</div>
            <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
              Stored locally in SQLite. Your private notes, flashcards, study guides, canvas drawings, and AI chat memories remain 100% on this device and are never automatically published.
            </p>
          </div>
        </div>
      </div>

      {/* Authorized Student Data Scopes */}
      <div className="p-4 rounded-lg border border-[#35383C] bg-[#17191C] space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-[#BCE5F8]">Authorized Student Data Scopes</h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-xs">
          {[
            { name: "Student Profile", desc: "Enrollment & Program" },
            { name: "Enrolled Courses", desc: "Terms & Course Codes" },
            { name: "Class Sections", desc: "Schedules & Locations" },
            { name: "Educator Profiles", desc: "Instructors & Office Hours" },
            { name: "Published Grades", desc: "Official Scores & Weights" },
            { name: "Assignments", desc: "Due Dates & Rubrics" },
            { name: "Submissions", desc: "Uploads & Versions" },
            { name: "Attendance", desc: "Status & Excused Notes" },
            { name: "Academic Feedback", desc: "Educator Comments" },
            { name: "Learning Materials", desc: "Syllabi & PDFs" },
            { name: "Calendar Events", desc: "Exams & Deadlines" },
            { name: "Announcements", desc: "Institution Notices" },
          ].map((item) => (
            <div key={item.name} className="p-2 rounded bg-[#222427] border border-[#35383C]">
              <div className="font-medium text-[#E8EAED] text-[11px] flex items-center gap-1.5">
                <CheckCircle2 size={11} className="text-[#39E58C]" />
                {item.name}
              </div>
              <div className="text-[10px] text-[#9CA3AF] mt-0.5">{item.desc}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Google Workspace & OAuth Integration */}
      <div className="p-4 rounded-lg border border-[#35383C] bg-[#17191C] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#BCE5F8]">
              Google Workspace & Study Tools Integration
            </h4>
            <p className="text-[11px] text-[#9CA3AF] mt-0.5">
              One shared client-side Google connection for Drive, Picker, Docs, Slides, Sheets, Calendar, Tasks, Forms, Classroom (read-only), and Gmail (read-only).
            </p>
          </div>
          <div className="flex items-center gap-2">
            {googleState.connected && googleState.verified ? (
              <>
                <button
                  type="button"
                  disabled={isTestingGoogle}
                  onClick={async () => {
                    setIsTestingGoogle(true);
                    setGoogleFeedback("Verifying token and probing all 10 Google APIs...");
                    const v = await googleOAuthManager.verifyConnection();
                    const diag = await googleWorkspaceService.runLiveConnectivityDiagnostics();
                    setGoogleProbes(diag.results);
                    setIsTestingGoogle(false);
                    const workingCount = diag.results.filter((r) => r.status === "working").length;
                    setGoogleFeedback(
                      v.ok
                        ? `Live verification complete: ${workingCount}/${diag.results.length} Google services working.`
                        : v.error || "Verification failed."
                    );
                  }}
                  className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw size={12} className={isTestingGoogle ? "animate-spin" : ""} />
                  {isTestingGoogle ? "Probing..." : "Verify APIs"}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await googleOAuthManager.signOut();
                    setGoogleProbes([]);
                    setGoogleFeedback("Signed out. In-memory OAuth credentials cleared.");
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292023] hover:bg-[#3a262b] text-[#FCA5A5] border border-[#5B2D36] cursor-pointer"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isSigningInGoogle}
                  onClick={async () => {
                    setIsSigningInGoogle(true);
                    setGoogleFeedback("Opening Google Workspace Authorization...");
                    const res = await googleOAuthManager.signIn();
                    if (res.ok) {
                      const diag = await googleWorkspaceService.runLiveConnectivityDiagnostics();
                      setGoogleProbes(diag.results);
                      const workingCount = diag.results.filter((r) => r.status === "working").length;
                      setGoogleFeedback(
                        `Verified ${res.state.email}: ${workingCount}/${diag.results.length} Google services working.`
                      );
                    } else {
                      setGoogleFeedback(res.error || "Google Workspace authorization failed.");
                    }
                    setIsSigningInGoogle(false);
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-white text-[#1f1f1f] hover:bg-[#f1f3f4] border border-[#dadce0] shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <svg width="14" height="14" viewBox="0 0 48 48" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  {isSigningInGoogle
                    ? "Connecting..."
                    : googleState.accountAuthenticated
                    ? "Authorize Google Workspace"
                    : "Sign in with Google"}
                </button>
                {googleState.accountAuthenticated && (
                  <button
                    type="button"
                    onClick={async () => {
                      await googleOAuthManager.signOut();
                      setGoogleProbes([]);
                      setGoogleFeedback("Signed out.");
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292023] hover:bg-[#3a262b] text-[#FCA5A5] border border-[#5B2D36] cursor-pointer"
                  >
                    Sign Out
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Verified Connection Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#222427] border border-[#35383C]">
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-[#E8EAED]">
              {googleState.connected && googleState.verified
                ? `Verified Workspace Account: ${googleState.email}`
                : googleState.accountAuthenticated
                ? `Signed in as ${googleState.email || googleState.displayName} (Workspace APIs not authorized)`
                : googleState.tokenExpired
                ? "Google Session Expired"
                : "Google Account Not Connected"}
            </div>
            <div className="text-[11px] text-[#9CA3AF]">
              {googleState.connected && googleState.verified
                ? `${googleState.scopes.length} OAuth scope(s) granted · In-memory session only · Project ${googleState.projectId}`
                : googleState.accountAuthenticated
                ? "Basic account access active. Click Authorize Google Workspace to enable Drive, Calendar, Classroom, Docs, Sheets, and Tasks."
                : googleState.verificationError || "Sign in with Google to verify live Workspace API access."}
            </div>
          </div>
          {googleState.connected && googleState.verified ? (
            <span className="text-[11px] font-mono text-[#39E58C] bg-[#39E58C]/10 border border-[#39E58C]/30 px-2 py-1 rounded">
              Verified Connected
            </span>
          ) : googleState.accountAuthenticated ? (
            <span className="text-[11px] font-mono text-[#BCE5F8] bg-[#BCE5F8]/10 border border-[#BCE5F8]/30 px-2 py-1 rounded">
              Basic Auth Only
            </span>
          ) : (
            <span className="text-[11px] font-mono text-amber-300 bg-amber-400/10 border border-amber-400/30 px-2 py-1 rounded">
              {googleState.tokenExpired ? "Expired" : "Disconnected"}
            </span>
          )}
        </div>

        {googleFeedback && (
          <div className="text-[11px] text-[#BCE5F8] font-mono px-1">{googleFeedback}</div>
        )}

        {/* Per-Service Live Authorization & Connectivity Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {Object.entries(WORKSPACE_SERVICES).map(([id, meta]) => {
            const authorized = googleOAuthManager.isServiceAuthorized(id);
            const probe = googleProbes.find((p) => p.id === id);
            const statusLabel = probe
              ? probe.status
              : !googleOAuthManager.isConfigured()
              ? "unconfigured"
              : authorized
              ? "authorized"
              : "disconnected";
            const badgeCls =
              statusLabel === "working" || statusLabel === "authorized"
                ? "text-[#39E58C] bg-[#39E58C]/10 border-[#39E58C]/30"
                : statusLabel === "blocked" || statusLabel === "failed"
                ? "text-[#FCA5A5] bg-red-500/10 border-red-500/30"
                : "text-[#9CA3AF] bg-[#1C2026] border-[#35383C]";
            return (
              <div key={id} className="p-2.5 rounded-lg bg-[#222427] border border-[#35383C] flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-[#E8EAED] text-[11px]">{meta.name}</div>
                  <div className="text-[10px] text-[#9CA3AF] mt-0.5 line-clamp-2">
                    {probe ? probe.message : meta.description}
                  </div>
                </div>
                <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border shrink-0 ${badgeCls}`}>
                  {statusLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default GoogleSettingsPanel;
