import React, { useEffect, useState } from "react";
import { useEscapeToClose } from "../hooks/useEscapeToClose";
import {
  X,
  Settings,
  Shield,
  Sliders,
  HardDrive,
  Cpu,
  Layers,
  Check,
  Activity,
  Network,
  Play,
  RotateCcw,
  RefreshCw,
  Trash2,
  Search,
  Lock,
  Sparkles,
  Zap,
  AlertCircle,
  BookOpen,
  Globe,
  GraduationCap,
  Database,
  FileText,
  CheckCircle2,
  ExternalLink,
  Plus,
} from "lucide-react";
import { settingsManager, FoundrySettings } from "../services/SettingsManager";
import { SaveRecoveryPanel } from "./SaveRecoveryPanel";
import type { SaveStatus } from "../services/SaveStateManager";
import type { BoardElement } from "../types";
import {
  diagnosticsManager,
  ExecutionLogRecord,
  ExecutionLogStatus,
  SystemMetric,
} from "../services/DiagnosticsManager";
import { applicationRegistry, ApplicationManifest } from "../services/ApplicationRegistry";
import { windowManager, FoundryWindow, PersistedLayoutSnapshot } from "../services/WindowManager";
import {
  communicationBridge,
  BRIDGE_PROTOCOL,
  BRIDGE_VERSION,
  BridgeResponse,
} from "../services/CommunicationBridge";
import {
  permissionManager,
  PermissionRule,
  PermissionState,
} from "../services/PermissionManager";
import {
  persistenceManager,
  STORAGE_KEYS,
  StorageVerificationResult,
} from "../services/PersistenceManager";
import { aiProviderManager } from "../services/ai/AIProviderManager";
import { aiPermissionPolicy } from "../services/ai/AIPermissionPolicy";
import { aiExecutionMonitor } from "../services/ai/AIExecutionMonitor";
import { aiToolRegistry } from "../services/ai/AIToolRegistry";
import {
  AIExecutionMetric,
  AIOperatingMode,
  AIPolicyDecision,
  AIToolPermissionCategory,
  OllamaModel,
  OllamaRunningModel,
  OllamaSettings,
  ProviderStatus,
} from "../services/ai/types";
import { sharedDatabaseClient, AcademicCourse, AcademicAssignment, AcademicTask, KnowledgeDocument, AIMemoryRecord } from "../services/data/SharedDatabaseClient";
import { knowledgeBaseManager, SUPPORTED_EXTRACTION_FORMATS } from "../services/knowledge/KnowledgeBaseManager";
import { ragEngine, RAGSettings } from "../services/rag/RAGEngine";
import { aiMemoryManager } from "../services/ai/AIMemoryManager";
import {
  googleOAuthManager,
  GoogleAccountState,
  ServiceProbeResult,
  WORKSPACE_SERVICES,
} from "../services/google/GoogleOAuthManager";
import { googleWorkspaceService } from "../services/google/GoogleWorkspaceService";
import { synchronizationManager, SyncTarget } from "../services/sync/SynchronizationManager";
import { canvasIntelligenceService, CanvasOperationRecord } from "../services/canvas/CanvasIntelligenceService";
import { sharedSpatialIndex } from "../services/canvas/SpatialIndex";
import { visualContextService, VisionCapabilityReport } from "../services/vision/VisualContextService";
import { applicationObjectManager } from "../services/canvas/ApplicationObjectManager";
import { institutionConnectionManager, InstitutionConfig, InstitutionConnectionStatus } from "../services/institution/InstitutionConnectionManager";
import { THEME } from "../theme";

export type SettingsTab =
  | "general"
  | "ollama"
  | "knowledge"
  | "google"
  | "academic"
  | "privacy"
  | "canvas"
  | "window"
  | "save"
  | "applications"
  | "bridge"
  | "permissions"
  | "storage"
  | "data"
  | "diagnostics";

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: SettingsTab;
  // UI-STD-001 Phase 7/8 — layout and save/recovery dashboard values.
  elementsCount?: number;
  saveStatus?: SaveStatus;
  lastSavedAt?: number | null;
  saveErrors?: number;
  pendingSaveCount?: number;
  boardId?: string;
  elements?: BoardElement[];
  lastSaveError?: string | null;
  boardRevision?: number;
  connectionStatus?: "connected" | "connecting" | "offline";
  onSaveNow?: () => Promise<any>;
  onBoardChanged?: () => void;
  onOpenBoard?: (boardId: string) => void;
  saveRecoveryInitialView?: "settings" | "history" | "recovery";
  onRecoveryStateChange?: (active: boolean) => void;
}

const STATUS_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  healthy: { label: "Healthy", cls: "bg-[#39E58C]/12 text-[#39E58C] border-[#39E58C]/30" },
  running: { label: "Running", cls: "bg-[#39E58C]/12 text-[#39E58C] border-[#39E58C]/30" },
  success: { label: "Success", cls: "bg-[#39E58C]/12 text-[#39E58C] border-[#39E58C]/30" },
  installed: { label: "Installed", cls: "bg-[#BCE5F8]/12 text-[#BCE5F8] border-[#BCE5F8]/30" },
  available: { label: "Available", cls: "bg-[#BCE5F8]/12 text-[#BCE5F8] border-[#BCE5F8]/30" },
  hidden: { label: "Hidden", cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]" },
  minimized: { label: "Minimized", cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]" },
  normal: { label: "Normal", cls: "bg-[#39E58C]/12 text-[#39E58C] border-[#39E58C]/30" },
  expanded: { label: "Expanded", cls: "bg-[#BCE5F8]/12 text-[#BCE5F8] border-[#BCE5F8]/30" },
  docked: { label: "Docked", cls: "bg-[#BCE5F8]/12 text-[#BCE5F8] border-[#BCE5F8]/30" },
  warning: { label: "Warning", cls: "bg-amber-500/12 text-amber-300 border-amber-500/30" },
  requires_configuration: {
    label: "Requires Config",
    cls: "bg-amber-500/12 text-amber-300 border-amber-500/30",
  },
  info: { label: "Info", cls: "bg-[#BCE5F8]/12 text-[#BCE5F8] border-[#BCE5F8]/30" },
  not_installed: { label: "Not Installed", cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]" },
  disabled: { label: "Disabled", cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]" },
  unverified: { label: "Unverified", cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]" },
  error: { label: "Error", cls: "bg-rose-500/12 text-rose-300 border-rose-500/30" },
};

function renderBadge(status: string, overrideLabel?: string) {
  const entry = STATUS_BADGE_MAP[status] || {
    label: status,
    cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${entry.cls}`}
    >
      {overrideLabel || entry.label}
    </span>
  );
}

function formatTime(ts: number): string {
  if (!ts) return "Not checked";
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab,
  elementsCount,
  saveStatus,
  lastSavedAt,
  saveErrors,
  pendingSaveCount,
  boardId,
  elements,
  lastSaveError,
  boardRevision,
  connectionStatus,
  onSaveNow,
  onBoardChanged,
  onOpenBoard,
  saveRecoveryInitialView,
  onRecoveryStateChange,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab || "general");
  const [settings, setSettings] = useState<FoundrySettings>(() => settingsManager.getSettings());
  const [savedNotice, setSavedNotice] = useState(false);

  // UI-STD-001 Phase 7 — workspace layout presets (named interface arrangements).
  const [presets, setPresets] = useState<Record<string, { savedAt: number; snapshot: PersistedLayoutSnapshot }>>(
    () =>
      persistenceManager.getJson<Record<string, { savedAt: number; snapshot: PersistedLayoutSnapshot }>>(
        STORAGE_KEYS.LAYOUT_PRESETS
      ) || {}
  );
  const [presetName, setPresetName] = useState("");

  const [windows, setWindows] = useState<FoundryWindow[]>(() => windowManager.getWindows());
  const [apps, setApps] = useState<ApplicationManifest[]>(() => applicationRegistry.list());
  const [appSearch, setAppSearch] = useState("");
  const [inspectedAppId, setInspectedAppId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ text: string; isError: boolean } | null>(null);

  const [rules, setRules] = useState<PermissionRule[]>(() => permissionManager.getRules());
  const [externalRestricted, setExternalRestricted] = useState<boolean>(() =>
    permissionManager.isExternalCommRestricted()
  );

  // Stage 2 AI & Ollama State
  const [ollamaSettings, setOllamaSettings] = useState<OllamaSettings>(() => aiProviderManager.getSettings());
  const [ollamaStatus, setOllamaStatus] = useState<ProviderStatus>(() => aiProviderManager.getStatus());
  const [ollamaModels, setOllamaModels] = useState<OllamaModel[]>(() => aiProviderManager.getModels());
  const [runningModels, setRunningModels] = useState<OllamaRunningModel[]>(() => aiProviderManager.getRunningModels());
  const [isTestingOllama, setIsTestingOllama] = useState(false);
  const [isRefreshingModels, setIsRefreshingModels] = useState(false);
  const [testGenPrompt, setTestGenPrompt] = useState("Reply with OK if you are operational.");
  const [testGenResult, setTestGenResult] = useState<{ ok: boolean; text: string; latencyMs?: number } | null>(null);
  const [isTestingGen, setIsTestingGen] = useState(false);
  const [aiMode, setAiMode] = useState<AIOperatingMode>(() => aiPermissionPolicy.getOperatingMode());
  const [aiRequireApproval, setAiRequireApproval] = useState<boolean>(() => aiPermissionPolicy.getRequireApproval());
  const [aiPolicy, setAiPolicy] = useState<Record<AIToolPermissionCategory, AIPolicyDecision>>(() =>
    aiPermissionPolicy.getPolicy()
  );
  const [aiToolOverrides, setAiToolOverrides] = useState<Record<string, AIPolicyDecision>>(() =>
    aiPermissionPolicy.getToolOverrides()
  );
  const [aiSessionTools, setAiSessionTools] = useState<string[]>(() =>
    aiPermissionPolicy.getSessionAllowedTools()
  );
  const [aiRuns, setAiRuns] = useState<AIExecutionMetric[]>(() => aiExecutionMonitor.getRuns());
  const [aiSummary, setAiSummary] = useState(() => aiExecutionMonitor.getSummary());

  // Stage 3 Data Intelligence & Google State
  const [ragSettings, setRagSettings] = useState<RAGSettings>(() => ragEngine.getSettings());
  const [ragTestResult, setRagTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [isTestingRag, setIsTestingRag] = useState(false);
  const [googleState, setGoogleState] = useState<GoogleAccountState>(() => googleOAuthManager.getState());
  const [isSigningInGoogle, setIsSigningInGoogle] = useState(false);
  const [isTestingGoogle, setIsTestingGoogle] = useState(false);
  const [googleFeedback, setGoogleFeedback] = useState<string | null>(null);
  const [googleProbes, setGoogleProbes] = useState<ServiceProbeResult[]>(() =>
    googleOAuthManager.getLastDiagnostics()
  );
  const [memoriesList, setMemoriesList] = useState<AIMemoryRecord[]>(() => sharedDatabaseClient.getMemories());
  const [newMemContent, setNewMemContent] = useState("");
  const [newMemType, setNewMemType] = useState<AIMemoryRecord["type"]>("preference");
  const [coursesList, setCoursesList] = useState<AcademicCourse[]>(() => sharedDatabaseClient.getCourses());
  const [assignmentsList, setAssignmentsList] = useState<AcademicAssignment[]>(() => sharedDatabaseClient.getAssignments());
  const [tasksList, setTasksList] = useState<AcademicTask[]>(() => sharedDatabaseClient.getTasks());
  const [docsList, setDocsList] = useState<KnowledgeDocument[]>(() => sharedDatabaseClient.getDocuments());
  const [dbStats, setDbStats] = useState<any>(null);
  const [syncTargetsList, setSyncTargetsList] = useState<SyncTarget[]>(() => synchronizationManager.getTargets());
  const [isSyncing, setIsSyncing] = useState<string | null>(null);

  // Institution Connection State
  const [instConfig, setInstConfig] = useState<InstitutionConfig>(() => institutionConnectionManager.getConfig());
  const [instStatus, setInstStatus] = useState<InstitutionConnectionStatus>(() => institutionConnectionManager.getStatus());
  const [isTestingInst, setIsTestingInst] = useState(false);
  const [instFeedback, setInstFeedback] = useState<string | null>(null);

  const [metrics, setMetrics] = useState<SystemMetric[]>(() => diagnosticsManager.getMetrics());
  const [logFilter, setLogFilter] = useState<"all" | ExecutionLogStatus>("all");
  const [execLogs, setExecLogs] = useState<ExecutionLogRecord[]>(() =>
    diagnosticsManager.getExecutionLog("all")
  );
  const [bridgeHistory, setBridgeHistory] = useState<BridgeResponse[]>(() =>
    communicationBridge.getHistory()
  );
  const [pingResult, setPingResult] = useState<string | null>(null);
  const [storageProbe, setStorageProbe] = useState<StorageVerificationResult | null>(() =>
    persistenceManager.getLastVerification()
  );

  // Wave 1 (MORPH transfer): database health + backup status indicators.
  const [backupStatus, setBackupStatus] = useState<any>(null);
  const [backupList, setBackupList] = useState<any[]>([]);
  const [backupBusy, setBackupBusy] = useState<string | null>(null);
  const [updateReadiness, setUpdateReadiness] = useState<any>(null);

  // Stage 5 Canvas Intelligence, Vision & Diagnostics State
  const [visionReport, setVisionReport] = useState<VisionCapabilityReport | null>(null);
  const [isCheckingVision, setIsCheckingVision] = useState(false);
  const [canvasDiag, setCanvasDiag] = useState(() => canvasIntelligenceService.getDiagnostics());
  const [canvasOps, setCanvasOps] = useState<CanvasOperationRecord[]>(() =>
    canvasIntelligenceService.getRecentOperations()
  );

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;

    const refreshAll = () => {
      setSettings(settingsManager.getSettings());
      setWindows(windowManager.getWindows());
      setApps(applicationRegistry.list());
      setRules(permissionManager.getRules());
      setExternalRestricted(permissionManager.isExternalCommRestricted());
      setMetrics(diagnosticsManager.getMetrics());
      setExecLogs(diagnosticsManager.getExecutionLog(logFilter));
      setBridgeHistory(communicationBridge.getHistory());
      setOllamaSettings(aiProviderManager.getSettings());
      setOllamaStatus(aiProviderManager.getStatus());
      setOllamaModels(aiProviderManager.getModels());
      setRunningModels(aiProviderManager.getRunningModels());
      setAiMode(aiPermissionPolicy.getOperatingMode());
      setAiRequireApproval(aiPermissionPolicy.getRequireApproval());
      setAiPolicy(aiPermissionPolicy.getPolicy());
      setAiToolOverrides(aiPermissionPolicy.getToolOverrides());
      setAiSessionTools(aiPermissionPolicy.getSessionAllowedTools());
      setAiRuns(aiExecutionMonitor.getRuns());
      setAiSummary(aiExecutionMonitor.getSummary());
      setMemoriesList(sharedDatabaseClient.getMemories());
      setCoursesList(sharedDatabaseClient.getCourses());
      setAssignmentsList(sharedDatabaseClient.getAssignments());
      setTasksList(sharedDatabaseClient.getTasks());
      setDocsList(sharedDatabaseClient.getDocuments());
      setSyncTargetsList(synchronizationManager.getTargets());
      setCanvasDiag(canvasIntelligenceService.getDiagnostics());
      setCanvasOps(canvasIntelligenceService.getRecentOperations());
    };

    refreshAll();
    sharedDatabaseClient.init().then(() => refreshAll());
    sharedDatabaseClient.getStats().then((s) => setDbStats(s));
    visualContextService.checkVisionCapability().then((r) => setVisionReport(r)).catch(() => {});

    const unsubSettings = settingsManager.subscribe(refreshAll);
    const unsubWin = windowManager.subscribe(refreshAll);
    const unsubApps = applicationRegistry.subscribe(refreshAll);
    const unsubPerms = permissionManager.subscribe(refreshAll);
    const unsubDiag = diagnosticsManager.subscribe(refreshAll);
    const unsubAI = aiProviderManager.subscribe(refreshAll);
    const unsubPolicy = aiPermissionPolicy.subscribe(refreshAll);
    const unsubMonitor = aiExecutionMonitor.subscribe(refreshAll);
    const unsubGoogle = googleOAuthManager.subscribe((g) => {
      setGoogleState(g);
      setGoogleProbes(googleOAuthManager.getLastDiagnostics());
    });
    const unsubDb = sharedDatabaseClient.subscribe(refreshAll);
    const unsubCanvas = canvasIntelligenceService.subscribe(refreshAll);
    const unsubInst = institutionConnectionManager.subscribe(() => {
      setInstConfig(institutionConnectionManager.getConfig());
      setInstStatus(institutionConnectionManager.getStatus());
    });

    return () => {
      unsubSettings();
      unsubWin();
      unsubApps();
      unsubPerms();
      unsubDiag();
      unsubAI();
      unsubPolicy();
      unsubMonitor();
      unsubGoogle();
      unsubDb();
      unsubCanvas();
      unsubInst();
    };
  }, [isOpen, logFilter]);

  useEffect(() => {
    if (!isOpen) return;
    setExecLogs(diagnosticsManager.getExecutionLog(logFilter));
  }, [isOpen, logFilter]);

  const showFeedback = (text: string, isError = false) => {
    setActionFeedback({ text, isError });
    window.setTimeout(() => {
      setActionFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3000);
  };

  const handleUpdate = <K extends keyof FoundrySettings>(
    category: K,
    values: Partial<FoundrySettings[K]>
  ) => {
    settingsManager.updateCategory(category, values);
    setSettings(settingsManager.getSettings());
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1500);
  };

  const handleBridgePing = async () => {
    const req = communicationBridge.createRequest({
      source: "foundry-settings",
      target: "foundry-host",
      operation: "system.ping",
      payload: {},
    });
    const res = await communicationBridge.send(req);
    setBridgeHistory(communicationBridge.getHistory());
    if (res.success) {
      setPingResult(
        `OK (${res.requestId}) · ${BRIDGE_PROTOCOL} v${BRIDGE_VERSION} at ${formatTime(res.timestamp)}`
      );
    } else {
      setPingResult(`Error: ${res.error?.message || "Ping failed"}`);
    }
  };

  const handleVerifyStorage = () => {
    const res = persistenceManager.verifyStorage();
    setStorageProbe(res);
    diagnosticsManager.verifyAll();
  };

  // Wave 1 (MORPH transfer): board database health, backups, guarded restore.
  const refreshBackupInfo = async () => {
    try {
      const [statusRes, listRes] = await Promise.all([
        fetch("/api/boards/backup-status"),
        fetch("/api/boards/backups"),
      ]);
      if (statusRes.ok) setBackupStatus(await statusRes.json());
      if (listRes.ok) {
        const data = await listRes.json();
        setBackupList(Array.isArray(data?.backups) ? data.backups : []);
      }
    } catch {
      // Server unreachable: leave previous values visible.
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === "data") {
      void refreshBackupInfo();
    }
  }, [isOpen, activeTab]);

  useEscapeToClose(isOpen, onClose);
  if (!isOpen) return null;

  const handleCreateBackup = async () => {
    setBackupBusy("create");
    try {
      const res = await fetch("/api/boards/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "manual" }),
      });
      const data = await res.json().catch(() => ({}));
      showFeedback(res.ok ? "Backup created and verified" : `Backup failed: ${data?.error || res.status}`, !res.ok);
      await refreshBackupInfo();
    } finally {
      setBackupBusy(null);
    }
  };

  const handleRestoreBackup = async (backupId: string, createdAt: number) => {
    const when = new Date(createdAt).toLocaleString();
    if (!window.confirm(`Restore this backup? The current database will be backed up first, then replaced with the snapshot from ${when}.`)) return;
    setBackupBusy(backupId);
    try {
      const res = await fetch(`/api/boards/backups/${encodeURIComponent(backupId)}/restore`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      showFeedback(res.ok ? "Backup restored safely" : `Restore failed: ${data?.error || res.status}`, !res.ok);
      await refreshBackupInfo();
    } finally {
      setBackupBusy(null);
    }
  };

  const handlePrepareForUpdate = async () => {
    setBackupBusy("prepare-update");
    try {
      const res = await fetch("/api/boards/update-preparation", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      setUpdateReadiness(data);
      showFeedback(res.ok ? "Update readiness verified; recovery backup created" : `Update readiness failed: ${data?.error || res.status}`, !res.ok);
      await refreshBackupInfo();
    } finally {
      setBackupBusy(null);
    }
  };

  const handleAppLaunch = (app: ApplicationManifest) => {
    const res = applicationRegistry.launch(app.id);
    if (!res.success) {
      showFeedback(res.error || `Could not launch ${app.name}`, true);
    } else {
      showFeedback(`${app.name} opened`);
    }
  };

  const handleAppFocus = (app: ApplicationManifest) => {
    const res = applicationRegistry.focus(app.id);
    if (!res.success) {
      showFeedback(res.error || `Could not focus ${app.name}`, true);
    } else {
      showFeedback(`${app.name} focused`);
    }
  };

  const handleAppClose = (app: ApplicationManifest) => {
    const res = applicationRegistry.close(app.id);
    if (!res.success) {
      showFeedback(res.error || `Could not hide ${app.name}`, true);
    } else {
      showFeedback(`${app.name} hidden`);
    }
  };

  const filteredApps = appSearch.trim()
    ? applicationRegistry.search(appSearch)
    : apps;

  const handleOllamaUpdate = async (patch: Partial<OllamaSettings>) => {
    await aiProviderManager.updateSettings(patch);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1500);
  };

  const handleTestOllamaConnection = async () => {
    setIsTestingOllama(true);
    try {
      const { probe } = await aiProviderManager.testAndDiscover();
      if (probe.connected) {
        showFeedback(`Connected to Ollama v${probe.version || "?"} (${probe.latencyMs}ms)`);
      } else {
        showFeedback(probe.error || "Ollama connection failed", true);
      }
    } finally {
      setIsTestingOllama(false);
    }
  };

  const handleRefreshOllamaModels = async () => {
    setIsRefreshingModels(true);
    try {
      const models = await aiProviderManager.refreshModels();
      showFeedback(`Discovered ${models.length} installed Ollama model${models.length === 1 ? "" : "s"}`);
    } catch (err: any) {
      showFeedback(err?.message || "Failed to refresh Ollama models", true);
    } finally {
      setIsRefreshingModels(false);
    }
  };

  const handleTestGenerate = async () => {
    setIsTestingGen(true);
    setTestGenResult(null);
    try {
      const res = await aiProviderManager.testGenerate(testGenPrompt);
      setTestGenResult({ ok: true, text: res.response || "(empty response)", latencyMs: res.latencyMs });
    } catch (err: any) {
      setTestGenResult({ ok: false, text: err?.message || "Generation failed" });
    } finally {
      setIsTestingGen(false);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<any> }> = [
    { id: "general", label: "Workspace & General", icon: Settings },
    { id: "ollama", label: "Ollama & AI Engine", icon: Sparkles },
    { id: "knowledge", label: "Knowledge & Memory", icon: BookOpen },
    { id: "google", label: "APIs & Integrations", icon: Globe },
    { id: "academic", label: "Academic Management", icon: GraduationCap },
    { id: "privacy", label: "Data & Privacy", icon: Database },
    { id: "canvas", label: "Canvas & Engines", icon: Sliders },
    { id: "window", label: "Window Management", icon: Layers },
    { id: "save", label: "Save & Recovery", icon: Shield },
    { id: "applications", label: "Applications", icon: Cpu },
    { id: "bridge", label: "Communication Bridge", icon: Network },
    { id: "permissions", label: "Permissions", icon: Shield },
    { id: "storage", label: "Storage & Persistence", icon: HardDrive },
    { id: "data", label: "Board Data & Backups", icon: Database },
    { id: "diagnostics", label: "Diagnostics & Log", icon: Activity },
  ];

  const recentBridgeErrors = communicationBridge.getRecentErrors();
  const registeredHostOps = communicationBridge.getRegisteredOperations("foundry-host");
  const unavailableBridgeOps = communicationBridge.getUnavailableOperations();

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="foundry-panel w-full max-w-5xl h-[740px] max-h-[90vh] rounded-lg border flex flex-col shadow-2xl overflow-hidden"
        style={{
          backgroundColor: THEME.panels,
          borderColor: THEME.borders,
          color: THEME.primaryText,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="foundry-panel-header h-13 px-5 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: THEME.borders, backgroundColor: THEME.mainBar }}
        >
          <div className="flex items-center gap-2.5">
            <Settings size={17} className="text-[#BCE5F8]" />
            <span className="font-semibold text-sm tracking-tight">
              Foundry System Settings
            </span>
            {savedNotice && (
              <span className="flex items-center gap-1 text-[11px] text-[#39E58C] bg-[#39E58C]/10 border border-[#39E58C]/25 px-2 py-0.5 rounded">
                <Check size={12} /> Saved
              </span>
            )}
            {actionFeedback && (
              <span
                className={`text-[11px] px-2 py-0.5 rounded border ${
                  actionFeedback.isError
                    ? "text-rose-300 bg-rose-500/10 border-rose-500/30"
                    : "text-[#BCE5F8] bg-[#BCE5F8]/10 border-[#BCE5F8]/30"
                }`}
              >
                {actionFeedback.text}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#292C30] text-[#9CA3AF] hover:text-[#E8EAED] cursor-pointer transition-colors"
            title="Close Settings"
          >
            <X size={17} />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex flex-1 overflow-hidden">
          {/* Sidebar */}
          <nav
            className="w-56 border-r foundry-scroll-area overflow-y-auto p-2.5 space-y-1 shrink-0"
            style={{ borderColor: THEME.borders, backgroundColor: THEME.mainBar }}
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`foundry-menu-item w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer text-left ${
                    isActive
                      ? "bg-[#292C30] text-[#E8EAED] border border-[#35383C]"
                      : "text-[#9CA3AF] hover:text-[#E8EAED] hover:bg-[#292C30]/50 border border-transparent"
                  }`}
                >
                  <Icon size={15} className={isActive ? "text-[#BCE5F8]" : "text-[#9CA3AF]"} />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Tab Pane */}
          <div className="flex-1 foundry-scroll-area overflow-y-auto p-6 space-y-6">
            {activeTab === "general" && (
              <div className="space-y-5">
                <div className="border-b pb-3" style={{ borderColor: THEME.borders }}>
                  <h3 className="text-sm font-semibold text-[#E8EAED]">Workspace & Appearance</h3>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    Configure workspace identity, saving preferences, and dark surface theme.
                  </p>
                </div>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
                      Workspace Display Name
                    </label>
                    <input
                      type="text"
                      value={settings.general.workspaceName}
                      onChange={(e) => handleUpdate("general", { workspaceName: e.target.value })}
                      className="w-full max-w-md bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-2 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-2xl">
                    <div>
                      <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
                        Color Theme
                      </label>
                      <select
                        value={settings.appearance.themeMode}
                        onChange={(e) =>
                          handleUpdate("appearance", { themeMode: e.target.value as any })
                        }
                        className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-2 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
                      >
                        <option value="dark">Foundry Dark (#0B0D0F)</option>
                        <option value="light">Light Mode</option>
                        <option value="system">System Preference</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5 tabular-nums">
                        Interface Scale ({settings.appearance.uiScale.toFixed(2)}x)
                      </label>
                      <input
                        type="range"
                        min="0.8"
                        max="1.2"
                        step="0.05"
                        value={settings.appearance.uiScale}
                        onChange={(e) =>
                          handleUpdate("appearance", { uiScale: parseFloat(e.target.value) })
                        }
                        className="w-full accent-[#BCE5F8] mt-2"
                      />
                    </div>
                  </div>
                  <div className="divide-y divide-[#35383C] border-t border-b border-[#35383C] max-w-2xl">
                    <label className="flex items-center justify-between py-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-medium text-[#E8EAED]">
                          Automatic Workspace Persistence
                        </div>
                        <div className="text-[11px] text-[#9CA3AF]">
                          Persist canvas changes and sync operations automatically
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings.general.autoSave}
                        onChange={(e) => handleUpdate("general", { autoSave: e.target.checked })}
                        className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between py-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-medium text-[#E8EAED]">
                          Show Collaborator Cursors
                        </div>
                        <div className="text-[11px] text-[#9CA3AF]">
                          Render live peer cursors and names on canvas
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings.collaboration.showCursors}
                        onChange={(e) =>
                          handleUpdate("collaboration", { showCursors: e.target.checked })
                        }
                        className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between py-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-medium text-[#E8EAED]">
                          Interface Audio Feedback
                        </div>
                        <div className="text-[11px] text-[#9CA3AF]">
                          Play subtle interaction sound cues
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings.general.soundEffects}
                        onChange={(e) =>
                          handleUpdate("general", { soundEffects: e.target.checked })
                        }
                        className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "ollama" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3" style={{ borderColor: THEME.borders }}>
                  <div>
                    <h3 className="text-sm font-semibold text-[#E8EAED]">
                      Ollama &amp; Local AI Engine (Stage 2)
                    </h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Configure local Ollama connectivity, model discovery, and inference parameters. No silent cloud fallback.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleTestOllamaConnection}
                      disabled={isTestingOllama}
                      className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#BCE5F8] text-[#0B0D0F] hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <Zap size={12} />
                      {isTestingOllama ? "Testing..." : "Test Connection"}
                    </button>
                    <button
                      onClick={handleRefreshOllamaModels}
                      disabled={isRefreshingModels}
                      className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw size={12} className={isRefreshingModels ? "animate-spin" : ""} />
                      Refresh Models
                    </button>
                  </div>
                </div>

                {/* Live Connection Banner */}
                <div
                  className={`p-3.5 rounded-lg border text-xs space-y-1.5 ${
                    ollamaStatus.connected
                      ? "border-[#39E58C]/30 bg-[#39E58C]/8"
                      : "border-[#35383C] bg-[#17191C]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          ollamaStatus.connected
                            ? "bg-[#39E58C]"
                            : ollamaStatus.lastCheckedAt
                            ? "bg-rose-400"
                            : "bg-[#9CA3AF]"
                        }`}
                      />
                      <span className="font-medium text-[#E8EAED]">
                        {ollamaStatus.connected
                          ? `Connected to Ollama v${ollamaStatus.version || "unknown"}`
                          : ollamaStatus.lastCheckedAt
                          ? "Ollama Disconnected"
                          : "Ollama Not Verified"}
                      </span>
                      {ollamaStatus.latencyMs !== null && ollamaStatus.connected && (
                        <span className="font-mono text-[11px] text-[#39E58C] tabular-nums">
                          {ollamaStatus.latencyMs}ms
                        </span>
                      )}
                    </div>
                    {renderBadge(
                      ollamaStatus.connected ? "healthy" : ollamaStatus.lastCheckedAt ? "error" : "unverified",
                      ollamaStatus.connected ? "Connected" : ollamaStatus.lastCheckedAt ? "Offline" : "Unverified"
                    )}
                  </div>
                  {ollamaStatus.error && (
                    <div className="text-[11px] text-rose-300">{ollamaStatus.error}</div>
                  )}
                  {ollamaStatus.guidance && (
                    <div className="text-[11px] text-[#9CA3AF] leading-relaxed">
                      {ollamaStatus.guidance}
                    </div>
                  )}
                  {ollamaStatus.isHostedOrigin && (
                    <div className="mt-1 p-2 rounded bg-[#222427] border border-[#35383C] text-[11px] text-[#BCE5F8] flex items-start gap-2">
                      <AlertCircle size={14} className="shrink-0 mt-0.5" />
                      <span>
                        Running from a remote browser origin ({typeof window !== "undefined" ? window.location.origin : ""}). Use <b>Direct Browser / Local Bridge</b> mode with{" "}
                        <code className="px-1 py-0.5 rounded bg-[#0B0D0F]">OLLAMA_ORIGINS="{typeof window !== "undefined" ? window.location.origin : "*"}" ollama serve</code> or an HTTPS local tunnel.
                      </span>
                    </div>
                  )}
                </div>

                {/* Connection Config */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
                      Connection Mode
                    </label>
                    <select
                      value={ollamaSettings.connectionMode}
                      onChange={(e) =>
                        handleOllamaUpdate({ connectionMode: e.target.value as "backend" | "direct" })
                      }
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-2 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
                    >
                      <option value="backend">Local Foundry Backend Proxy (/api/ai → Ollama)</option>
                      <option value="direct">Direct Browser / Local AI Bridge (CORS)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
                      Ollama Endpoint URL
                    </label>
                    <input
                      type="text"
                      value={ollamaSettings.baseUrl}
                      onChange={(e) => handleOllamaUpdate({ baseUrl: e.target.value })}
                      placeholder="http://127.0.0.1:11434"
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-2 text-xs font-mono text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
                    />
                  </div>
                </div>

                {/* Model Selection & Capabilities */}
                <div className="p-3.5 rounded-lg border border-[#35383C] bg-[#17191C] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-[#E8EAED]">
                        Active Ollama Model ({ollamaModels.length} discovered)
                      </div>
                      <div className="text-[11px] text-[#9CA3AF]">
                        Discovered live via <code className="font-mono">/api/tags</code>. Never hardcoded.
                      </div>
                    </div>
                    <select
                      value={ollamaSettings.selectedModel || ""}
                      onChange={(e) => aiProviderManager.selectModel(e.target.value || null)}
                      className="foundry-control min-w-56 bg-[#222427] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
                    >
                      {ollamaModels.length === 0 ? (
                        <option value="">No installed models detected</option>
                      ) : (
                        ollamaModels.map((m) => (
                          <option key={m.name} value={m.name}>
                            {m.name}
                            {m.details?.parameter_size ? ` (${m.details.parameter_size})` : ""}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  {ollamaSettings.selectedModel && (() => {
                    const activeInfo = ollamaModels.find((m) => m.name === ollamaSettings.selectedModel);
                    if (!activeInfo) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                        <span className="px-2 py-0.5 rounded bg-[#222427] border border-[#35383C] text-[#9CA3AF]">
                          Tools:{" "}
                          <b className={activeInfo.supportsTools ? "text-[#39E58C]" : "text-amber-300"}>
                            {activeInfo.supportsTools === undefined
                              ? "Inspecting..."
                              : activeInfo.supportsTools
                              ? "Supported"
                              : "Text-only"}
                          </b>
                        </span>
                        {activeInfo.contextLength && (
                          <span className="px-2 py-0.5 rounded bg-[#222427] border border-[#35383C] text-[#9CA3AF] tabular-nums">
                            Model Max Ctx: <b className="text-[#E8EAED]">{activeInfo.contextLength}</b>
                          </span>
                        )}
                        {activeInfo.details?.quantization_level && (
                          <span className="px-2 py-0.5 rounded bg-[#222427] border border-[#35383C] text-[#9CA3AF]">
                            Quant: <b className="text-[#E8EAED]">{activeInfo.details.quantization_level}</b>
                          </span>
                        )}
                      </div>
                    );
                  })()}

                  {runningModels.length > 0 && (
                    <div className="pt-2 border-t border-[#35383C] text-[11px] text-[#9CA3AF]">
                      Loaded in memory (`/api/ps`):{" "}
                      <span className="font-mono text-[#39E58C]">
                        {runningModels.map((r) => r.name).join(", ")}
                      </span>
                    </div>
                  )}
                </div>

                {/* Inference Parameters */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1 tabular-nums">
                      Temperature ({ollamaSettings.temperature.toFixed(2)})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={2}
                      step={0.05}
                      value={ollamaSettings.temperature}
                      onChange={(e) =>
                        handleOllamaUpdate({ temperature: Math.max(0, Math.min(2, parseFloat(e.target.value) || 0)) })
                      }
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#E8EAED] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                      Context Window (num_ctx)
                    </label>
                    <input
                      type="number"
                      min={512}
                      max={131072}
                      step={512}
                      value={ollamaSettings.numCtx}
                      onChange={(e) =>
                        handleOllamaUpdate({ numCtx: Math.max(512, parseInt(e.target.value || "4096", 10)) })
                      }
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#E8EAED] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                      Max Output (num_predict)
                    </label>
                    <input
                      type="number"
                      min={64}
                      max={16384}
                      step={64}
                      value={ollamaSettings.numPredict}
                      onChange={(e) =>
                        handleOllamaUpdate({ numPredict: Math.max(64, parseInt(e.target.value || "1024", 10)) })
                      }
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#E8EAED] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                      Keep Alive
                    </label>
                    <input
                      type="text"
                      value={ollamaSettings.keepAlive}
                      onChange={(e) => handleOllamaUpdate({ keepAlive: e.target.value })}
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#E8EAED]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                      top_p
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      value={ollamaSettings.topP}
                      onChange={(e) =>
                        handleOllamaUpdate({ topP: Math.max(0, Math.min(1, parseFloat(e.target.value) || 0.9)) })
                      }
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#E8EAED] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                      top_k
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={ollamaSettings.topK}
                      onChange={(e) =>
                        handleOllamaUpdate({ topK: Math.max(1, parseInt(e.target.value || "40", 10)) })
                      }
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#E8EAED] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                      repeat_penalty
                    </label>
                    <input
                      type="number"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={ollamaSettings.repeatPenalty}
                      onChange={(e) =>
                        handleOllamaUpdate({
                          repeatPenalty: Math.max(0.5, Math.min(2, parseFloat(e.target.value) || 1.1)),
                        })
                      }
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#E8EAED] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                      Timeout (ms)
                    </label>
                    <input
                      type="number"
                      min={3000}
                      max={300000}
                      step={1000}
                      value={ollamaSettings.timeoutMs}
                      onChange={(e) =>
                        handleOllamaUpdate({ timeoutMs: Math.max(3000, parseInt(e.target.value || "60000", 10)) })
                      }
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#E8EAED] tabular-nums"
                    />
                  </div>
                </div>

                {/* Toggles */}
                <div className="divide-y divide-[#35383C] border-t border-b border-[#35383C]">
                  <label className="flex items-center justify-between py-2.5 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-[#E8EAED]">Enable Ollama AI Engine</div>
                      <div className="text-[11px] text-[#9CA3AF]">Allow Foundry AI Chat to send prompts to Ollama</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={ollamaSettings.enabled}
                      onChange={(e) => handleOllamaUpdate({ enabled: e.target.checked })}
                      className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between py-2.5 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-[#E8EAED]">Stream Responses</div>
                      <div className="text-[11px] text-[#9CA3AF]">Stream tokens incrementally over NDJSON</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={ollamaSettings.streaming}
                      onChange={(e) => handleOllamaUpdate({ streaming: e.target.checked })}
                      className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between py-2.5 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-[#E8EAED]">Auto-Discover Models on Startup</div>
                      <div className="text-[11px] text-[#9CA3AF]">Probe Ollama and refresh installed model list when Foundry loads</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={ollamaSettings.autoDiscoverOnStartup}
                      onChange={(e) => handleOllamaUpdate({ autoDiscoverOnStartup: e.target.checked })}
                      className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                    />
                  </label>
                </div>

                {/* Test Generation */}
                <div className="p-3.5 rounded-lg border border-[#35383C] bg-[#17191C] space-y-2.5">
                  <div className="text-xs font-medium text-[#E8EAED]">Test Live Generation</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={testGenPrompt}
                      onChange={(e) => setTestGenPrompt(e.target.value)}
                      className="foundry-control flex-1 bg-[#222427] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
                    />
                    <button
                      onClick={handleTestGenerate}
                      disabled={isTestingGen}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#BCE5F8] border border-[#35383C] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {isTestingGen ? "Running..." : "Test Generation"}
                    </button>
                  </div>
                  {testGenResult && (
                    <div
                      className={`p-2.5 rounded border text-xs font-mono whitespace-pre-wrap ${
                        testGenResult.ok
                          ? "border-[#39E58C]/30 bg-[#39E58C]/10 text-[#39E58C]"
                          : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                      }`}
                    >
                      {testGenResult.ok && testGenResult.latencyMs !== undefined
                        ? `[${testGenResult.latencyMs}ms] ${testGenResult.text}`
                        : testGenResult.text}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === "google" && (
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
            )}

            {activeTab === "canvas" && (
              <div className="space-y-5">
                <div className="border-b pb-3" style={{ borderColor: THEME.borders }}>
                  <h3 className="text-sm font-semibold text-[#E8EAED]">
                    Canvas, Vector & HTML Engines
                  </h3>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    Viewport defaults, grid spacing, drawing smoothing, and iframe sandbox isolation.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-2xl">
                  <div>
                    <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5 tabular-nums">
                      Default Zoom ({Math.round(settings.canvas.defaultZoom * 100)}%)
                    </label>
                    <input
                      type="range"
                      min="0.5"
                      max="1.5"
                      step="0.1"
                      value={settings.canvas.defaultZoom}
                      onChange={(e) =>
                        handleUpdate("canvas", { defaultZoom: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#BCE5F8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5 tabular-nums">
                      Grid Dot Spacing ({settings.canvas.gridDotSpacing}px)
                    </label>
                    <input
                      type="range"
                      min="12"
                      max="48"
                      step="4"
                      value={settings.canvas.gridDotSpacing}
                      onChange={(e) =>
                        handleUpdate("canvas", { gridDotSpacing: parseInt(e.target.value, 10) })
                      }
                      className="w-full accent-[#BCE5F8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5 tabular-nums">
                      Pan Speed Multiplier ({settings.navigation.panSpeed.toFixed(1)}x)
                    </label>
                    <input
                      type="range"
                      min="0.5"
                      max="2.0"
                      step="0.1"
                      value={settings.navigation.panSpeed}
                      onChange={(e) =>
                        handleUpdate("navigation", { panSpeed: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#BCE5F8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5 tabular-nums">
                      Path Smoothing Level ({settings.drawing.smoothingLevel.toFixed(1)})
                    </label>
                    <input
                      type="range"
                      min="1.0"
                      max="5.0"
                      step="0.5"
                      value={settings.drawing.smoothingLevel}
                      onChange={(e) =>
                        handleUpdate("drawing", { smoothingLevel: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#BCE5F8]"
                    />
                  </div>
                </div>
                <div className="divide-y divide-[#35383C] border-t border-b border-[#35383C] max-w-2xl">
                  <label className="flex items-center justify-between py-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-[#E8EAED]">Smart Alignment Guides</div>
                      <div className="text-[11px] text-[#9CA3AF]">
                        Display alignment snap guides while dragging objects
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.canvas.smartGuides}
                      onChange={(e) => handleUpdate("canvas", { smartGuides: e.target.checked })}
                      className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between py-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-[#E8EAED]">Invert Vertical Scroll</div>
                      <div className="text-[11px] text-[#9CA3AF]">
                        Invert wheel direction for vertical canvas pan
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.navigation.invertScroll}
                      onChange={(e) =>
                        handleUpdate("navigation", { invertScroll: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between py-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-[#E8EAED]">
                        HTML Sandbox Isolation
                      </div>
                      <div className="text-[11px] text-[#9CA3AF]">
                        Render imported HTML cards inside sandboxed frames
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.htmlEngine.sandboxIsolation}
                      onChange={(e) =>
                        handleUpdate("htmlEngine", { sandboxIsolation: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                    />
                  </label>
                </div>

                {/* Stage 5: Canvas Intelligence & Scopes */}
                <div className="pt-4 space-y-4 max-w-2xl">
                  <div className="border-b pb-2" style={{ borderColor: THEME.borders }}>
                    <h4 className="text-xs font-semibold text-[#E8EAED]">
                      Canvas Intelligence & AI Context Scopes
                    </h4>
                    <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                      Control how AI reads spatial board context, proposes links, and protects locked objects.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
                        Default AI Context Scope
                      </label>
                      <select
                        value={settings.canvasIntelligence.defaultScope}
                        onChange={(e) => {
                          const scope = e.target.value as FoundrySettings["canvasIntelligence"]["defaultScope"];
                          handleUpdate("canvasIntelligence", { defaultScope: scope });
                          canvasIntelligenceService.setActiveScope(scope);
                        }}
                        className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
                      >
                        <option value="auto">Auto (Selection → Visible)</option>
                        <option value="selection">Selection</option>
                        <option value="visible">Visible Viewport</option>
                        <option value="frame">Active Frame</option>
                        <option value="group">Active Group</option>
                        <option value="course">Course Objects</option>
                        <option value="workspace">Workspace</option>
                        <option value="all">Entire Canvas</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5 tabular-nums">
                        Default Layout Gap ({settings.intelligentLayouts.defaultGap}px)
                      </label>
                      <input
                        type="range"
                        min="12"
                        max="64"
                        step="4"
                        value={settings.intelligentLayouts.defaultGap}
                        onChange={(e) =>
                          handleUpdate("intelligentLayouts", { defaultGap: parseInt(e.target.value, 10) })
                        }
                        className="w-full accent-[#BCE5F8]"
                      />
                    </div>
                  </div>
                  <div className="divide-y divide-[#35383C] border border-[#35383C] rounded-lg bg-[#17191C] px-3">
                    <label className="flex items-center justify-between py-2.5 cursor-pointer">
                      <div>
                        <div className="text-xs font-medium text-[#E8EAED]">Preview Layouts Before Apply</div>
                        <div className="text-[11px] text-[#9CA3AF]">Show ghost outlines and arrows before committing spatial rearrangements</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings.intelligentLayouts.previewBeforeApply}
                        onChange={(e) => handleUpdate("intelligentLayouts", { previewBeforeApply: e.target.checked })}
                        className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between py-2.5 cursor-pointer">
                      <div>
                        <div className="text-xs font-medium text-[#E8EAED]">Floating Selection AI Toolbar</div>
                        <div className="text-[11px] text-[#9CA3AF]">Show compact Ask AI / Organize / Connect bar over selected objects</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings.canvasIntelligence.showSelectionToolbar}
                        onChange={(e) => handleUpdate("canvasIntelligence", { showSelectionToolbar: e.target.checked })}
                        className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between py-2.5 cursor-pointer">
                      <div>
                        <div className="text-xs font-medium text-[#E8EAED]">Confirm Multi-Object Mutations</div>
                        <div className="text-[11px] text-[#9CA3AF]">Require explicit confirmation or preview before batch canvas edits</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings.canvasIntelligence.confirmMultiObjectMutations}
                        onChange={(e) => handleUpdate("canvasIntelligence", { confirmMultiObjectMutations: e.target.checked })}
                        className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                {/* Stage 5: Interactive Application Cards & Visual Intelligence */}
                <div className="pt-2 space-y-4 max-w-2xl">
                  <div className="border-b pb-2" style={{ borderColor: THEME.borders }}>
                    <h4 className="text-xs font-semibold text-[#E8EAED]">
                      Interactive App Objects & Visual Intelligence
                    </h4>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5 tabular-nums">
                        Max Active Expanded App Cards ({settings.interactiveApps.maxActiveInstances})
                      </label>
                      <input
                        type="range"
                        min="2"
                        max="16"
                        step="1"
                        value={settings.interactiveApps.maxActiveInstances}
                        onChange={(e) =>
                          handleUpdate("interactiveApps", { maxActiveInstances: parseInt(e.target.value, 10) })
                        }
                        className="w-full accent-[#BCE5F8]"
                      />
                      <div className="text-[11px] text-[#9CA3AF] mt-1 tabular-nums">
                        Active on canvas: {applicationObjectManager.getActiveCount()} · Suspended: {applicationObjectManager.getSuspendedCount()}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg border border-[#35383C] bg-[#17191C] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#E8EAED]">Local Ollama Vision</span>
                        <button
                          onClick={() => {
                            setIsCheckingVision(true);
                            visualContextService
                              .checkVisionCapability()
                              .then((r) => setVisionReport(r))
                              .finally(() => setIsCheckingVision(false));
                          }}
                          disabled={isCheckingVision}
                          className="px-2 py-0.5 rounded text-[10px] bg-[#292C30] hover:bg-[#35383C] text-[#BCE5F8] border border-[#35383C] cursor-pointer"
                        >
                          {isCheckingVision ? "Checking..." : "Probe Vision"}
                        </button>
                      </div>
                      <div className="text-[11px] text-[#9CA3AF]">
                        {visionReport
                          ? visionReport.activeModelSupportsVision
                            ? `Ready via ${visionReport.activeModel}`
                            : visionReport.limitationMessage || "No vision model active"
                          : "Checking Ollama model capabilities..."}
                      </div>
                      {visionReport && visionReport.availableVisionModels.length > 0 && (
                        <div className="text-[10px] font-mono text-[#39E58C]">
                          Vision models: {visionReport.availableVisionModels.join(", ")}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "save" && (
              <div className="space-y-5">
                {boardId && elements && onSaveNow && onBoardChanged ? (
                  <SaveRecoveryPanel
                    boardId={boardId}
                    elements={elements}
                    saveStatus={saveStatus || "saved"}
                    lastSavedAt={lastSavedAt}
                    saveErrors={saveErrors}
                    lastSaveError={lastSaveError}
                    pendingSaveCount={pendingSaveCount}
                    boardRevision={boardRevision}
                    connectionStatus={connectionStatus}
                    onSaveNow={onSaveNow}
                    onBoardChanged={onBoardChanged}
                    onOpenBoard={onOpenBoard}
                    initialView={saveRecoveryInitialView}
                    onRecoveryStateChange={onRecoveryStateChange}
                  />
                ) : (
                  <div className="text-xs text-[#9CA3AF]">Save state is unavailable until the board is connected.</div>
                )}
              </div>
            )}

            {activeTab === "window" && (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: THEME.borders }}>
                  <div>
                    <h3 className="text-sm font-semibold text-[#E8EAED]">
                      Window Management ({windows.length} registered)
                    </h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Coordinate floating windows, companion gap spacing, and saved coordinates.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      windowManager.resetLayout();
                      showFeedback("Window positions reset to defaults");
                    }}
                    className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw size={13} className="text-[#BCE5F8]" />
                    Reset Window Positions
                  </button>
                </div>

                {/* UI-STD-001 Phase 7 — Layout Management dashboard. All values
                    come from actual tracked state; reset only touches interface
                    positions, never canvas elements. */}
                <div className="rounded-lg border border-[#35383C] bg-[#17191C] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-[#E8EAED] uppercase tracking-wide">
                      Layout Management
                    </h4>
                    {saveStatus && (
                      <span
                        className="text-[10px] font-mono px-2 py-0.5 rounded-full border"
                        style={{
                          color:
                            saveStatus === "saved"
                              ? "#39E58C"
                              : saveStatus === "failed"
                                ? "#F87171"
                                : saveStatus === "offline"
                                  ? "#9CA3AF"
                                  : "#FBBF24",
                          borderColor: "#35383C",
                        }}
                      >
                        {saveStatus === "saved"
                          ? "SAVED"
                          : saveStatus === "saving"
                            ? "SAVING…"
                            : saveStatus === "pending"
                              ? "PENDING"
                              : saveStatus === "failed"
                                ? "FAILED"
                                : "OFFLINE"}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
                    <div>
                      <div className="text-lg font-mono text-[#E8EAED]">{elementsCount ?? "—"}</div>
                      <div className="text-[10px] text-[#9CA3AF] uppercase">Tracked elements</div>
                    </div>
                    <div>
                      <div className="text-lg font-mono text-[#E8EAED]">{windows.length}</div>
                      <div className="text-[10px] text-[#9CA3AF] uppercase">Tracked panels</div>
                    </div>
                    <div>
                      <div className="text-lg font-mono text-[#E8EAED]">{pendingSaveCount ?? 0}</div>
                      <div className="text-[10px] text-[#9CA3AF] uppercase">Pending changes</div>
                    </div>
                    <div>
                      <div className="text-lg font-mono text-[#E8EAED]">{saveErrors ?? 0}</div>
                      <div className="text-[10px] text-[#9CA3AF] uppercase">Save errors</div>
                    </div>
                  </div>

                  <div className="text-[11px] text-[#9CA3AF]">
                    Last saved: {lastSavedAt ? new Date(lastSavedAt).toLocaleTimeString() : "No confirmed save this session"}
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {(
                      [
                        ["restoreViewport", "Restore viewport"],
                        ["rememberPositions", "Remember panel positions"],
                        ["rememberDisplaySizes", "Remember display sizes"],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-1.5 text-[11px] text-[#E8EAED] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settings.windowManagement[key] !== false}
                          onChange={(e) =>
                            handleUpdate("windowManagement", {
                              [key]: e.target.checked,
                            } as Partial<FoundrySettings["windowManagement"]>)
                          }
                          className="accent-[#BCE5F8]"
                        />
                        {label}
                      </label>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => {
                        windowManager.persistLayout();
                        showFeedback("Interface layout saved to local storage");
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#BCE5F8] text-[#0B0D0F] hover:bg-[#a5d4ec] cursor-pointer"
                    >
                      Save Layout
                    </button>
                    <button
                      onClick={() => {
                        // Saved layout is applied by WindowManager registration at
                        // startup, so restoring means reloading from storage.
                        window.location.reload();
                      }}
                      title="Reloads Foundry; the last saved interface layout is restored at startup"
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer"
                    >
                      Restore Last Saved Layout
                    </button>
                    <button
                      onClick={() => {
                        windowManager.resetLayout();
                        showFeedback("Interface positions reset — canvas elements unchanged");
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer"
                    >
                      Reset Interface Positions
                    </button>
                  </div>

                  {/* Workspace layout presets: capture the current interface
                      arrangement; applying writes the snapshot to the existing
                      window-layout store and reloads to restore it. */}
                  <div className="border-t border-[#35383C] pt-3 space-y-2">
                    <div className="text-[11px] font-medium text-[#9CA3AF] uppercase">Workspace Presets</div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value)}
                        placeholder="Preset name (e.g. Document Review)"
                        className="foundry-control flex-1 bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
                      />
                      <button
                        onClick={() => {
                          const name = presetName.trim();
                          if (!name) return;
                          windowManager.persistLayout();
                          const snapshot = windowManager.getSavedLayout();
                          if (!snapshot) {
                            showFeedback("Could not capture current layout", true);
                            return;
                          }
                          const next = { ...presets, [name]: { savedAt: Date.now(), snapshot } };
                          persistenceManager.setJson(STORAGE_KEYS.LAYOUT_PRESETS, next);
                          setPresets(next);
                          setPresetName("");
                          showFeedback(`Preset "${name}" saved`);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer whitespace-nowrap"
                      >
                        Save Preset
                      </button>
                    </div>
                    {Object.keys(presets).length === 0 ? (
                      <div className="text-[11px] text-[#9CA3AF]">
                        No custom presets yet. Built-in one-click arrangements (Drawing / Workflow / Document Review)
                        can be captured as custom presets.
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {Object.keys(presets).map((name) => {
                          const preset = presets[name];
                          return (
                          <div key={name} className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[#E8EAED] truncate">
                              {name}
                              <span className="text-[#9CA3AF] text-[10px] ml-2">
                                {new Date(preset.savedAt).toLocaleString()}
                              </span>
                            </span>
                            <span className="flex gap-1 shrink-0">
                              <button
                                onClick={() => {
                                  if (windowManager.replaceSavedLayout(preset.snapshot)) {
                                    window.location.reload();
                                  } else {
                                    showFeedback("Could not apply preset", true);
                                  }
                                }}
                                className="px-2 py-1 rounded text-[11px] bg-[#292C30] hover:bg-[#35383C] text-[#BCE5F8] border border-[#35383C] cursor-pointer"
                              >
                                Apply
                              </button>
                              <button
                                onClick={() => {
                                  const next = { ...presets };
                                  delete next[name];
                                  persistenceManager.setJson(STORAGE_KEYS.LAYOUT_PRESETS, next);
                                  setPresets(next);
                                }}
                                className="px-2 py-1 rounded text-[11px] bg-[#292C30] hover:bg-[#35383C] text-[#F87171] border border-[#35383C] cursor-pointer"
                              >
                                Delete
                              </button>
                            </span>
                          </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5 tabular-nums">
                      Companion Gap ({settings.windowManagement.companionGap}px)
                    </label>
                    <input
                      type="range"
                      min="16"
                      max="48"
                      step="2"
                      value={settings.windowManagement.companionGap}
                      onChange={(e) =>
                        handleUpdate("windowManagement", {
                          companionGap: parseInt(e.target.value, 10),
                        })
                      }
                      className="w-full accent-[#BCE5F8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
                      Default Width (px)
                    </label>
                    <input
                      type="number"
                      min={360}
                      max={1200}
                      value={settings.windowManagement.defaultControllerWidth}
                      onChange={(e) =>
                        handleUpdate("windowManagement", {
                          defaultControllerWidth: Math.max(360, parseInt(e.target.value || "600", 10)),
                        })
                      }
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] tabular-nums outline-none focus:border-[#BCE5F8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
                      Default Height (px)
                    </label>
                    <input
                      type="number"
                      min={240}
                      max={900}
                      value={settings.windowManagement.defaultControllerHeight}
                      onChange={(e) =>
                        handleUpdate("windowManagement", {
                          defaultControllerHeight: Math.max(240, parseInt(e.target.value || "330", 10)),
                        })
                      }
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] tabular-nums outline-none focus:border-[#BCE5F8]"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between py-2.5 border-t border-b border-[#35383C] cursor-pointer">
                  <div>
                    <div className="text-xs font-medium text-[#E8EAED]">Remember Window Positions</div>
                    <div className="text-[11px] text-[#9CA3AF]">
                      Persist window coordinates, size, and state in localStorage
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.windowManagement.rememberPositions}
                    onChange={(e) =>
                      handleUpdate("windowManagement", { rememberPositions: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                  />
                </label>

                <div className="foundry-scroll-area overflow-x-auto border border-[#35383C] rounded-lg bg-[#17191C]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#35383C] text-[11px] text-[#9CA3AF]">
                        <th className="py-2 px-3 font-medium">Window</th>
                        <th className="py-2 px-3 font-medium">Mode</th>
                        <th className="py-2 px-3 font-medium">Bounds</th>
                        <th className="py-2 px-3 font-medium">State</th>
                        <th className="py-2 px-3 font-medium text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#35383C]">
                      {windows.map((w) => (
                        <tr key={w.windowId} className="hover:bg-[#222427]">
                          <td className="py-2 px-3">
                            <div className="font-medium text-[#E8EAED]">{w.title}</div>
                            <div className="text-[10px] font-mono text-[#9CA3AF]">
                              {w.windowId}
                              {w.parentWindowId ? ` → ${w.parentWindowId}` : ""}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-[11px] text-[#9CA3AF]">{w.displayMode}</td>
                          <td className="py-2 px-3 text-[11px] font-mono text-[#9CA3AF] tabular-nums whitespace-nowrap">
                            {w.position.x},{w.position.y} · {w.size.width}×{w.size.height}
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-1.5">
                              {renderBadge(w.state)}
                              {w.focused && (
                                <span className="text-[10px] text-[#BCE5F8] font-medium">Focused</span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              {!w.visible ? (
                                <button
                                  onClick={() => windowManager.open(w.windowId)}
                                  className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#E8EAED] cursor-pointer"
                                >
                                  Show
                                </button>
                              ) : (
                                <>
                                  <button
                                    onClick={() => windowManager.focus(w.windowId)}
                                    className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#BCE5F8] cursor-pointer"
                                  >
                                    Focus
                                  </button>
                                  {w.windowId === "education-controller-main" &&
                                    (w.state === "minimized" ? (
                                      <button
                                        onClick={() => windowManager.restore(w.windowId)}
                                        className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#39E58C] cursor-pointer"
                                      >
                                        Restore
                                      </button>
                                    ) : (
                                      <button
                                        onClick={() => windowManager.minimize(w.windowId)}
                                        className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#9CA3AF] hover:text-[#E8EAED] cursor-pointer"
                                      >
                                        Minimize
                                      </button>
                                    ))}
                                  <button
                                    onClick={() => windowManager.close(w.windowId)}
                                    className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#9CA3AF] hover:text-[#E8EAED] cursor-pointer"
                                  >
                                    Hide
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === "applications" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3" style={{ borderColor: THEME.borders }}>
                  <div>
                    <h3 className="text-sm font-semibold text-[#E8EAED]">
                      Application Registry ({apps.length} manifests)
                    </h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Installed apps, Stage 1 unconfigured apps, operational capabilities, and AI status.
                    </p>
                  </div>
                  <div className="relative w-64">
                    <Search size={13} className="absolute left-2.5 top-2.5 text-[#9CA3AF]" />
                    <input
                      type="text"
                      placeholder="Filter applications..."
                      value={appSearch}
                      onChange={(e) => setAppSearch(e.target.value)}
                      className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
                    />
                  </div>
                </div>

                <div className="foundry-scroll-area overflow-x-auto border border-[#35383C] rounded-lg bg-[#17191C]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#35383C] text-[11px] text-[#9CA3AF]">
                        <th className="py-2 px-3 font-medium">Application</th>
                        <th className="py-2 px-3 font-medium">Category</th>
                        <th className="py-2 px-3 font-medium">Install</th>
                        <th className="py-2 px-3 font-medium">Runtime</th>
                        <th className="py-2 px-3 font-medium">AI</th>
                        <th className="py-2 px-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#35383C]">
                      {filteredApps.map((app) => {
                        const installed = applicationRegistry.isInstalled(app.id);
                        const isInspected = inspectedAppId === app.id;
                        const canOpenClose =
                          app.host === "education-controller" || app.id === "education-controller";

                        return (
                          <React.Fragment key={app.id}>
                            <tr className="hover:bg-[#222427]">
                              <td className="py-2.5 px-3">
                                <div className="font-medium text-[#E8EAED]">
                                  {app.name}{" "}
                                  <span className="text-[10px] font-mono text-[#9CA3AF] tabular-nums">
                                    v{app.version}
                                  </span>
                                </div>
                                <div className="text-[11px] text-[#9CA3AF] font-mono">{app.id}</div>
                              </td>
                              <td className="py-2.5 px-3 text-[11px] text-[#9CA3AF] capitalize">
                                {app.category}
                              </td>
                              <td className="py-2.5 px-3">
                                {installed
                                  ? renderBadge("installed", "Installed")
                                  : renderBadge("not_installed", "Not Installed")}
                              </td>
                              <td className="py-2.5 px-3">{renderBadge(app.status)}</td>
                              <td className="py-2.5 px-3 text-[11px] text-[#9CA3AF] whitespace-nowrap">
                                {app.ai.connected ? "Connected" : "Not Connected"}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <div className="inline-flex items-center gap-1">
                                  {canOpenClose && (
                                    <>
                                      <button
                                        onClick={() => handleAppLaunch(app)}
                                        className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#BCE5F8] cursor-pointer"
                                      >
                                        Open
                                      </button>
                                      {app.status === "running" && (
                                        <>
                                          <button
                                            onClick={() => handleAppFocus(app)}
                                            className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#E8EAED] cursor-pointer"
                                          >
                                            Focus
                                          </button>
                                          <button
                                            onClick={() => handleAppClose(app)}
                                            className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#9CA3AF] hover:text-[#E8EAED] cursor-pointer"
                                          >
                                            Hide
                                          </button>
                                        </>
                                      )}
                                    </>
                                  )}
                                  {!installed && (
                                    <button
                                      onClick={() => handleAppLaunch(app)}
                                      className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#9CA3AF] cursor-pointer"
                                    >
                                      Test Launch
                                    </button>
                                  )}
                                  <button
                                    onClick={() =>
                                      setInspectedAppId(isInspected ? null : app.id)
                                    }
                                    className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#9CA3AF] hover:text-[#E8EAED] cursor-pointer"
                                  >
                                    {isInspected ? "Close" : "Inspect"}
                                  </button>
                                </div>
                              </td>
                            </tr>
                            {isInspected && (
                              <tr className="bg-[#222427]">
                                <td colSpan={6} className="p-3 text-[11px] space-y-2 border-t border-[#35383C]">
                                  <div className="text-[#E8EAED]">{app.description}</div>
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                                    <div>
                                      <span className="text-[#9CA3AF] block mb-0.5">
                                        Display Modes & Host
                                      </span>
                                      <span className="font-mono text-[#E8EAED]">
                                        host={app.host} · modes=
                                        {app.displayModes.length ? app.displayModes.join(", ") : "none"}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[#9CA3AF] block mb-0.5">Dependencies</span>
                                      <span className="font-mono text-[#E8EAED]">
                                        {app.dependencies.length ? app.dependencies.join(", ") : "None"}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[#9CA3AF] block mb-0.5">
                                        Operational Capabilities (Stage 1)
                                      </span>
                                      <span className="font-mono text-[#39E58C]">
                                        {app.capabilities.length ? app.capabilities.join(", ") : "None"}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[#9CA3AF] block mb-0.5">
                                        Planned Capabilities (Stage 2)
                                      </span>
                                      <span className="font-mono text-[#9CA3AF]">
                                        {app.plannedCapabilities.length
                                          ? app.plannedCapabilities.join(", ")
                                          : "None"}
                                      </span>
                                    </div>
                                  </div>
                                  {app.recentErrors && app.recentErrors.length > 0 && (
                                    <div className="pt-1 text-rose-300 font-mono">
                                      Recent errors: {app.recentErrors.join(" | ")}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === "bridge" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3" style={{ borderColor: THEME.borders }}>
                  <div>
                    <h3 className="text-sm font-semibold text-[#E8EAED]">
                      Communication Bridge ({BRIDGE_PROTOCOL} v{BRIDGE_VERSION})
                    </h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Envelope validation, handshake status, registered operations, and correlated request history.
                    </p>
                  </div>
                  <button
                    onClick={handleBridgePing}
                    className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#BCE5F8] text-[#0B0D0F] hover:opacity-90 cursor-pointer whitespace-nowrap"
                  >
                    <Play size={12} />
                    Run system.ping
                  </button>
                </div>

                {pingResult && (
                  <div className="px-3 py-2 rounded-lg border border-[#39E58C]/30 bg-[#39E58C]/10 text-xs font-mono text-[#39E58C]">
                    {pingResult}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-lg border border-[#35383C] bg-[#17191C]">
                    <div className="text-[11px] text-[#9CA3AF]">Bridge Runtime</div>
                    <div className="mt-1 font-medium text-[#E8EAED]">
                      {communicationBridge.isInitialized() ? "Initialized" : "Uninitialized"} ·{" "}
                      {communicationBridge.isTransportAttached()
                        ? "postMessage active"
                        : "Internal only"}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-[#35383C] bg-[#17191C]">
                    <div className="text-[11px] text-[#9CA3AF]">Registered Operations</div>
                    <div className="mt-1 font-medium text-[#E8EAED] tabular-nums">
                      {registeredHostOps.length} active · {unavailableBridgeOps.length} Stage 2 gated
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-[#35383C] bg-[#17191C]">
                    <div className="text-[11px] text-[#9CA3AF]">Trusted Modules</div>
                    <div className="mt-1 font-medium text-[#E8EAED] tabular-nums">
                      {communicationBridge.getConnectedModules().length} connected
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-3 rounded-lg border border-[#35383C] bg-[#17191C]">
                    <div className="text-[11px] font-medium text-[#9CA3AF] mb-2">
                      Registered Host Operations
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {registeredHostOps.map((op) => (
                        <span
                          key={op}
                          className="px-1.5 py-0.5 rounded bg-[#222427] border border-[#35383C] font-mono text-[10px] text-[#E8EAED]"
                        >
                          {op}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-[#35383C] bg-[#17191C]">
                    <div className="text-[11px] font-medium text-[#9CA3AF] mb-2">
                      Unavailable Stage 2 Operations & Errors ({recentBridgeErrors.length})
                    </div>
                    <div className="space-y-1.5">
                      {unavailableBridgeOps.map((u) => (
                        <div key={u.operation} className="text-[11px] font-mono text-amber-300">
                          {u.operation}: <span className="text-[#9CA3AF]">{u.reason}</span>
                        </div>
                      ))}
                      {recentBridgeErrors.slice(0, 4).map((err) => (
                        <div key={err.requestId} className="text-[11px] text-rose-300 font-mono">
                          {err.operation} [{err.error?.code}]: {err.error?.message}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="foundry-scroll-area overflow-x-auto border border-[#35383C] rounded-lg bg-[#17191C]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#35383C] text-[11px] text-[#9CA3AF]">
                        <th className="py-2 px-3 font-medium">Time</th>
                        <th className="py-2 px-3 font-medium">Request ID</th>
                        <th className="py-2 px-3 font-medium">Operation</th>
                        <th className="py-2 px-3 font-medium">Target → Source</th>
                        <th className="py-2 px-3 font-medium">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#35383C]">
                      {bridgeHistory.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-4 px-3 text-center text-[#9CA3AF]">
                            No bridge requests dispatched yet. Run system.ping to test.
                          </td>
                        </tr>
                      ) : (
                        bridgeHistory.slice(0, 20).map((item) => (
                          <tr key={item.requestId} className="hover:bg-[#222427]">
                            <td className="py-2 px-3 font-mono text-[11px] text-[#9CA3AF] tabular-nums whitespace-nowrap">
                              {formatTime(item.timestamp)}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-[#9CA3AF]">
                              {item.requestId}
                            </td>
                            <td className="py-2 px-3 font-mono text-[#E8EAED]">
                              {item.operation || "—"}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-[#9CA3AF]">
                              {item.target} → {item.source}
                            </td>
                            <td className="py-2 px-3">
                              {item.success
                                ? renderBadge("success", "OK")
                                : renderBadge("error", item.error?.code || "Error")}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === "permissions" && (
              <div className="space-y-5">
                <div className="border-b pb-3" style={{ borderColor: THEME.borders }}>
                  <h3 className="text-sm font-semibold text-[#E8EAED]">
                    AI Tool Policy &amp; Access Control (Stage 2)
                  </h3>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    Configure AI operating modes, tool approval policy, and module bridge permissions. Destructive and external scopes remain locked Deny.
                  </p>
                </div>

                {/* AI Operating Mode & Approval Policy */}
                <div className="p-3.5 rounded-lg border border-[#35383C] bg-[#17191C] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-[#E8EAED]">AI Operating Mode</div>
                      <div className="text-[11px] text-[#9CA3AF]">
                        Chat = no tools · Review = read-only · Assist = ask before mutations · Execute = active tools
                      </div>
                    </div>
                    <select
                      value={aiMode}
                      onChange={(e) => aiPermissionPolicy.setOperatingMode(e.target.value as AIOperatingMode)}
                      className="bg-[#222427] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8] cursor-pointer"
                    >
                      <option value="chat">Chat (Conversational only)</option>
                      <option value="assist">Assist (Read + Ask before edits)</option>
                      <option value="execute">Execute (Workspace tool actions)</option>
                      <option value="review">Review (Read-only inspection)</option>
                    </select>
                  </div>
                  <label className="flex items-center justify-between pt-2 border-t border-[#35383C] cursor-pointer">
                    <span className="text-xs text-[#E8EAED]">Require explicit user approval for Ask First operations</span>
                    <input
                      type="checkbox"
                      checked={aiRequireApproval}
                      onChange={(e) => aiPermissionPolicy.setRequireApproval(e.target.checked)}
                      className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                    />
                  </label>
                </div>

                {/* AI Tool Categories */}
                <div className="divide-y divide-[#35383C] border border-[#35383C] rounded-lg bg-[#17191C]">
                  {(
                    [
                      ["read", "Read canvas, apps, windows & active course", "read"],
                      ["open_focus", "Open / focus applications and canvas objects", "open_focus"],
                      ["create_modify", "Create or modify canvas notes, shapes, frames", "create_modify"],
                      ["move_multiple", "Move or resize objects and windows", "move_multiple"],
                      ["change_app_data", "Create or modify application study data", "change_app_data"],
                      ["delete_data", "Delete workspace or study data", "delete_data"],
                      ["external_share", "External sharing / network exfiltration", "external_share"],
                      ["system_command", "System / shell commands", "system_command"],
                    ] as Array<[AIToolPermissionCategory, string, string]>
                  ).map(([cat, label]) => {
                    const locked = aiPermissionPolicy.isCategoryLocked(cat);
                    const decision = aiPolicy[cat];
                    return (
                      <div key={cat} className="flex items-center justify-between gap-4 p-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-[#E8EAED]">{label}</span>
                            <span className="text-[10px] font-mono text-[#9CA3AF]">{cat}</span>
                            {locked && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-rose-300">
                                <Lock size={10} /> Locked Deny
                              </span>
                            )}
                          </div>
                        </div>
                        {locked ? (
                          renderBadge("error", "Deny")
                        ) : (
                          <select
                            value={decision}
                            onChange={(e) =>
                              aiPermissionPolicy.setCategoryDecision(cat, e.target.value as AIPolicyDecision)
                            }
                            className="bg-[#222427] border border-[#35383C] rounded-lg px-2.5 py-1 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8] cursor-pointer"
                          >
                            <option value="allow">Allow</option>
                            <option value="ask_first">Ask First</option>
                            <option value="deny">Deny</option>
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="border-b pb-2 pt-2 flex items-center justify-between" style={{ borderColor: THEME.borders }}>
                  <div>
                    <h4 className="text-xs font-semibold text-[#E8EAED]">Per-Tool Permissions &amp; Session Grants</h4>
                    <p className="text-[11px] text-[#9CA3AF]">
                      Review or revoke Always Allow overrides and temporary session permissions granted during AI Chat approvals.
                    </p>
                  </div>
                  {(Object.keys(aiToolOverrides).length > 0 || aiSessionTools.length > 0) && (
                    <button
                      type="button"
                      onClick={() => aiPermissionPolicy.revokeAllToolPermissions()}
                      className="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] text-rose-300 cursor-pointer shrink-0"
                    >
                      Revoke All
                    </button>
                  )}
                </div>

                <div className="divide-y divide-[#35383C] border border-[#35383C] rounded-lg bg-[#17191C]">
                  {Object.keys(aiToolOverrides).length === 0 && aiSessionTools.length === 0 ? (
                    <div className="p-3 text-xs text-[#9CA3AF]">
                      No custom per-tool overrides or session grants active. Low-risk local academic tools run without repeated prompts; external/account tools ask first.
                    </div>
                  ) : (
                    <>
                      {Object.entries(aiToolOverrides).map(([toolName, decision]) => (
                        <div key={`ovr_${toolName}`} className="flex items-center justify-between gap-3 p-3">
                          <div className="min-w-0">
                            <div className="text-xs font-mono text-[#E8EAED] truncate">{toolName}</div>
                            <div className="text-[10px] text-[#9CA3AF]">Saved tool preference</div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <select
                              value={decision}
                              onChange={(e) =>
                                aiPermissionPolicy.setToolDecision(toolName, e.target.value as AIPolicyDecision)
                              }
                              className="bg-[#222427] border border-[#35383C] rounded-lg px-2 py-1 text-xs text-[#E8EAED] outline-none"
                            >
                              <option value="allow">Always Allow</option>
                              <option value="ask_first">Ask First</option>
                              <option value="deny">Deny</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => aiPermissionPolicy.clearToolOverride(toolName)}
                              className="px-2 py-1 rounded bg-[#222427] hover:bg-rose-500/20 border border-[#35383C] text-[11px] text-[#9CA3AF] hover:text-rose-300 cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                        </div>
                      ))}
                      {aiSessionTools.map((toolName) => (
                        <div key={`ses_${toolName}`} className="flex items-center justify-between gap-3 p-3">
                          <div className="min-w-0">
                            <div className="text-xs font-mono text-[#BCE5F8] truncate">{toolName}</div>
                            <div className="text-[10px] text-[#9CA3AF]">Allowed for current session</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => aiPermissionPolicy.revokeSessionTool(toolName)}
                            className="px-2.5 py-1 rounded bg-[#222427] hover:bg-rose-500/20 border border-[#35383C] text-[11px] text-rose-300 cursor-pointer shrink-0"
                          >
                            Revoke Session
                          </button>
                        </div>
                      ))}
                    </>
                  )}
                </div>

                <div className="border-b pb-2 pt-2" style={{ borderColor: THEME.borders }}>
                  <h4 className="text-xs font-semibold text-[#E8EAED]">Module Bridge Scopes</h4>
                </div>

                <div className="divide-y divide-[#35383C] border border-[#35383C] rounded-lg bg-[#17191C]">
                  {rules.map((rule) => (
                    <div key={rule.scope} className="flex items-center justify-between gap-4 p-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-[#E8EAED]">{rule.label}</span>
                          <span className="text-[10px] font-mono text-[#9CA3AF]">{rule.scope}</span>
                          {!rule.mutable && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-[#9CA3AF]">
                              <Lock size={10} /> Stage 1 Locked
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#9CA3AF] mt-0.5">{rule.description}</div>
                      </div>
                      {rule.mutable ? (
                        <select
                          value={rule.state}
                          onChange={(e) =>
                            permissionManager.setRuleState(
                              rule.scope,
                              e.target.value as PermissionState
                            )
                          }
                          className="bg-[#222427] border border-[#35383C] rounded-lg px-2.5 py-1 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8] cursor-pointer"
                        >
                          <option value="allow">Allow</option>
                          <option value="ask_first">Ask First</option>
                          <option value="deny">Deny</option>
                        </select>
                      ) : (
                        renderBadge(
                          rule.state === "unavailable" ? "requires_configuration" : "error",
                          rule.state === "unavailable" ? "Unavailable (Stage 2)" : "Denied"
                        )
                      )}
                    </div>
                  ))}
                </div>

                <div className="divide-y divide-[#35383C] border-t border-b border-[#35383C]">
                  <label className="flex items-center justify-between py-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-[#E8EAED]">
                        Restrict External Communication
                      </div>
                      <div className="text-[11px] text-[#9CA3AF]">
                        Block external cross-origin requests beyond verified host handshakes
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={externalRestricted}
                      onChange={(e) => permissionManager.setExternalCommRestricted(e.target.checked)}
                      className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between py-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-[#E8EAED]">Allow Guest Edits</div>
                      <div className="text-[11px] text-[#9CA3AF]">
                        Permit connected collaborators to edit board elements
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.permissions.allowGuestEdits}
                      onChange={(e) =>
                        handleUpdate("permissions", { allowGuestEdits: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            )}

            {activeTab === "data" && (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: THEME.borders }}>
                  <div>
                    <h3 className="text-sm font-semibold text-[#E8EAED]">Board Database & Backups</h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Verified SQLite snapshots with automatic daily backups, integrity checks and safe restore.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void refreshBackupInfo()}
                      className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer"
                    >
                      <RefreshCw size={13} className="text-[#BCE5F8]" />
                      Refresh
                    </button>
                    <button
                      onClick={() => void handleCreateBackup()}
                      disabled={backupBusy !== null}
                      className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#BCE5F8]/15 hover:bg-[#BCE5F8]/25 text-[#E8EAED] border border-[#BCE5F8]/30 cursor-pointer disabled:opacity-50"
                    >
                      <Database size={13} className="text-[#BCE5F8]" />
                      {backupBusy === "create" ? "Backing up…" : "Back up now"}
                    </button>
                    <button
                      onClick={() => void handlePrepareForUpdate()}
                      disabled={backupBusy !== null}
                      className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 size={13} className="text-[#39E58C]" />
                      {backupBusy === "prepare-update" ? "Checking…" : "Check update readiness"}
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-[#35383C] bg-[#17191C] text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#E8EAED]">Database Health</span>
                    {renderBadge(
                      backupStatus?.databaseHealth === "HEALTHY" ? "healthy" : backupStatus ? "error" : "unverified",
                      backupStatus?.databaseHealth || "Unknown"
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#E8EAED]">Backup Schedule</span>
                    {renderBadge(
                      backupStatus?.backupHealth === "HEALTHY" ? "healthy" : backupStatus ? "warning" : "unverified",
                      backupStatus?.status || "Unknown"
                    )}
                  </div>
                  {backupStatus && (
                    <div className="text-[11px] text-[#9CA3AF] tabular-nums space-y-0.5">
                      <div>Schema version: {backupStatus.currentSchemaVersion ?? "unknown"} · App: {backupStatus.applicationVersion}</div>
                      <div>Verified backups: {backupStatus.backupCount} · Total size: {(backupStatus.storageBytes / 1024).toFixed(1)} KB</div>
                      <div>
                        Last verified backup:{" "}
                        {backupStatus.lastBackup ? new Date(backupStatus.lastBackup.createdAt).toLocaleString() : "none yet"}
                        {backupStatus.lastBackup ? ` (${backupStatus.lastBackup.reason})` : ""}
                      </div>
                      {backupStatus.nextBackupAt ? (
                        <div>Next automatic backup: {new Date(backupStatus.nextBackupAt).toLocaleString()}</div>
                      ) : null}
                      <div>Recovery availability: {backupStatus.recoveryAvailability || "unknown"} · Integrity: {backupStatus.databaseHealth || "unknown"}</div>
                    </div>
                  )}
                </div>

                {updateReadiness && (
                  <div className="p-3.5 rounded-lg border border-[#35383C] bg-[#17191C] text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#E8EAED]">Update Readiness</span>
                      {renderBadge(updateReadiness.ready ? "healthy" : "error", updateReadiness.ready ? "READY" : "NOT READY")}
                    </div>
                    <div className="text-[11px] text-[#9CA3AF] tabular-nums">
                      App {updateReadiness.applicationVersion} · schema {updateReadiness.currentSchemaVersion}/{updateReadiness.supportedSchemaVersion} · migration {updateReadiness.migrationRequired ? "required" : "not required"}
                    </div>
                    <div className="text-[11px] text-[#9CA3AF]">Dependencies: SQLite {updateReadiness.dependencies?.sqlite ? "available" : "unavailable"} · storage {updateReadiness.dependencies?.filesystem ? "available" : "unavailable"}</div>
                    {updateReadiness.backup && <div className="text-[11px] text-[#9CA3AF]">Verified recovery backup: {new Date(updateReadiness.backup.createdAt).toLocaleString()}</div>}
                  </div>
                )}

                <div className="border border-[#35383C] rounded-lg bg-[#17191C] p-3 text-xs">
                  <div className="text-[11px] font-medium text-[#9CA3AF] mb-2">Backup History (restore rolls back safely — a fresh backup of the current database is taken first)</div>
                  {backupList.length === 0 ? (
                    <div className="text-[11px] text-[#9CA3AF]">No backups yet. Use “Back up now” or wait for the daily 02:00 snapshot.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {backupList.map((backup) => (
                        <div key={backup.backupId} className="flex items-center justify-between gap-2 py-1.5 border-b border-[#35383C]/60 last:border-0">
                          <div className="min-w-0">
                            <div className="font-mono text-[11px] text-[#E8EAED] truncate">
                              {new Date(backup.createdAt).toLocaleString()} · {backup.reason}
                            </div>
                            <div className="text-[10px] text-[#9CA3AF] tabular-nums">
                              {(backup.fileSize / 1024).toFixed(1)} KB · schema v{backup.schemaVersion} · {backup.integrityStatus}
                            </div>
                          </div>
                          <button
                            onClick={() => void handleRestoreBackup(backup.backupId, backup.createdAt)}
                            disabled={backupBusy !== null || backup.integrityStatus !== "ok"}
                            className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer disabled:opacity-40 shrink-0"
                          >
                            <RotateCcw size={11} />
                            {backupBusy === backup.backupId ? "Restoring…" : "Restore"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === "storage" && (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: THEME.borders }}>
                  <div>
                    <h3 className="text-sm font-semibold text-[#E8EAED]">Storage & Persistence</h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Manage browser persistence drivers and run real storage round-trip verification.
                    </p>
                  </div>
                  <button
                    onClick={handleVerifyStorage}
                    className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer"
                  >
                    <RefreshCw size={13} className="text-[#BCE5F8]" />
                    Verify Storage R/W
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
                    Persistence Driver
                  </label>
                  <select
                    value={settings.storage.persistenceDriver}
                    onChange={(e) =>
                      handleUpdate("storage", { persistenceDriver: e.target.value as any })
                    }
                    className="w-full max-w-md bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-2 text-xs text-[#E8EAED] outline-none"
                  >
                    <option value="localStorage">localStorage + Server SQLite Sync</option>
                    <option value="indexedDb">IndexedDB High Capacity</option>
                  </select>
                </div>

                <div className="p-3.5 rounded-lg border border-[#35383C] bg-[#17191C] text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#E8EAED]">Last Storage Probe</span>
                    {storageProbe
                      ? renderBadge(
                          storageProbe.available && storageProbe.writable ? "healthy" : "error",
                          storageProbe.available && storageProbe.writable ? "Verified R/W" : "Failed"
                        )
                      : renderBadge("unverified")}
                  </div>
                  {storageProbe && (
                    <div className="text-[11px] text-[#9CA3AF] tabular-nums">
                      Keys in localStorage: {storageProbe.keyCount} · Checked at{" "}
                      {formatTime(storageProbe.verifiedAt)}
                      {storageProbe.error ? ` · ${storageProbe.error}` : ""}
                    </div>
                  )}
                </div>

                <div className="border border-[#35383C] rounded-lg bg-[#17191C] p-3 text-xs space-y-1.5">
                  <div className="text-[11px] font-medium text-[#9CA3AF]">Managed Storage Keys</div>
                  {Object.entries(STORAGE_KEYS).map(([name, key]) => (
                    <div key={key} className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-[#9CA3AF]">{name}</span>
                      <span className="text-[#E8EAED]">{key}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === "diagnostics" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3" style={{ borderColor: THEME.borders }}>
                  <div>
                    <h3 className="text-sm font-semibold text-[#E8EAED]">
                      System Diagnostics & Execution Log
                    </h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Live verified subsystem checks and bounded bridge/lifecycle execution trace.
                    </p>
                  </div>
                  <button
                    onClick={() => diagnosticsManager.verifyAll()}
                    className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#BCE5F8] text-[#0B0D0F] hover:opacity-90 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw size={12} />
                    Run Verification
                  </button>
                </div>

                {/* Subsystem Health Table */}
                <div className="foundry-scroll-area overflow-x-auto border border-[#35383C] rounded-lg bg-[#17191C]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#35383C] text-[11px] text-[#9CA3AF]">
                        <th className="py-2 px-3 font-medium">Subsystem</th>
                        <th className="py-2 px-3 font-medium">Status</th>
                        <th className="py-2 px-3 font-medium">Measurement</th>
                        <th className="py-2 px-3 font-medium text-right">Verified At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#35383C]">
                      {metrics.map((metric) => (
                        <tr key={metric.id} className="hover:bg-[#222427]">
                          <td className="py-2 px-3 font-medium text-[#E8EAED]">{metric.name}</td>
                          <td className="py-2 px-3">{renderBadge(metric.status)}</td>
                          <td className="py-2 px-3 text-[11px] text-[#9CA3AF]">
                            <span className="text-[#E8EAED]">{String(metric.value)}</span>
                            {metric.message ? ` — ${metric.message}` : ""}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-[11px] text-[#9CA3AF] tabular-nums whitespace-nowrap">
                            {formatTime(metric.timestamp)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Stage 2 AI Execution Monitor */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-[#E8EAED]">
                      AI Execution Monitor ({aiToolRegistry.listTools(false).length} active tools)
                    </h4>
                    <div className="text-[11px] font-mono text-[#9CA3AF] tabular-nums">
                      Runs: {aiSummary.totalRequests} · Completed: {aiSummary.completedRequests} · Cancelled: {aiSummary.cancelledRequests} · Failed: {aiSummary.failedRequests}
                      {aiSummary.avgFirstTokenLatencyMs !== null ? ` · Avg TTFT: ${aiSummary.avgFirstTokenLatencyMs}ms` : ""} · Tokens In/Out: {aiSummary.totalInputTokens}/{aiSummary.totalOutputTokens}
                    </div>
                  </div>
                  <div className="foundry-scroll-area overflow-x-auto max-h-48 overflow-y-auto border border-[#35383C] rounded-lg bg-[#17191C]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-[#17191C]">
                        <tr className="border-b border-[#35383C] text-[11px] text-[#9CA3AF]">
                          <th className="py-1.5 px-3 font-medium">Model</th>
                          <th className="py-1.5 px-3 font-medium">Status</th>
                          <th className="py-1.5 px-3 font-medium">TTFT / Dur</th>
                          <th className="py-1.5 px-3 font-medium">Tokens (In/Out)</th>
                          <th className="py-1.5 px-3 font-medium text-right">Speed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#35383C]">
                        {aiRuns.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-3 px-3 text-center text-[#9CA3AF]">
                              No AI inference runs recorded yet.
                            </td>
                          </tr>
                        ) : (
                          aiRuns.slice(0, 20).map((run) => (
                            <tr key={run.requestId} className="hover:bg-[#222427]">
                              <td className="py-1.5 px-3 font-mono text-[#E8EAED]">{run.model}</td>
                              <td className="py-1.5 px-3">
                                {run.cancelled
                                  ? renderBadge("warning", "Cancelled")
                                  : run.errorCode
                                  ? renderBadge("error", run.errorCode)
                                  : renderBadge("success", "OK")}
                              </td>
                              <td className="py-1.5 px-3 font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                                {run.firstTokenLatencyMs !== null ? `${run.firstTokenLatencyMs}ms` : "—"} / {run.durationMs}ms
                              </td>
                              <td className="py-1.5 px-3 font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                                {run.inputTokens}/{run.outputTokens}
                                {run.estimatedMetrics ? " (est.)" : ""}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                                {run.tokensPerSec ? `${run.tokensPerSec} tok/s` : "—"}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Stage 5 Canvas Intelligence & Spatial Telemetry */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-[#E8EAED]">
                      Stage 5 — Canvas Spatial Index & AI Operations
                    </h4>
                    <div className="text-[11px] font-mono text-[#9CA3AF] tabular-nums">
                      Objects: {canvasDiag.totalObjects} · Cells: {sharedSpatialIndex.getStats().cellCount} · Scope: {canvasDiag.effectiveScope} · Layout: {canvasDiag.performance.lastLayoutComputeMs}ms · Sync: {canvasDiag.performance.lastIndexSyncMs}ms
                    </div>
                  </div>
                  <div className="foundry-scroll-area overflow-x-auto max-h-44 overflow-y-auto border border-[#35383C] rounded-lg bg-[#17191C]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-[#17191C]">
                        <tr className="border-b border-[#35383C] text-[11px] text-[#9CA3AF]">
                          <th className="py-1.5 px-3 font-medium">Tool</th>
                          <th className="py-1.5 px-3 font-medium">Status</th>
                          <th className="py-1.5 px-3 font-medium">Affected</th>
                          <th className="py-1.5 px-3 font-medium">Duration</th>
                          <th className="py-1.5 px-3 font-medium">Summary</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#35383C]">
                        {canvasOps.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-3 px-3 text-center text-[#9CA3AF]">
                              No AI canvas operations recorded yet.
                            </td>
                          </tr>
                        ) : (
                          canvasOps.slice(0, 15).map((op) => (
                            <tr key={op.id} className="hover:bg-[#222427]">
                              <td className="py-1.5 px-3 font-mono text-[#E8EAED]">{op.toolName}</td>
                              <td className="py-1.5 px-3">{renderBadge(op.status === "executed" ? "success" : op.status === "failed" ? "error" : "info", op.status)}</td>
                              <td className="py-1.5 px-3 font-mono text-[11px] text-[#9CA3AF] tabular-nums">{op.affectedIds.length}</td>
                              <td className="py-1.5 px-3 font-mono text-[11px] text-[#9CA3AF] tabular-nums">{op.durationMs}ms</td>
                              <td className="py-1.5 px-3 text-[11px] text-[#9CA3AF] max-w-xs truncate">{op.summary}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Execution Log */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "info", label: "Information" },
                          { id: "success", label: "Success" },
                          { id: "warning", label: "Warning" },
                          { id: "error", label: "Error" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          onClick={() => setLogFilter(f.id)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                            logFilter === f.id
                              ? "bg-[#292C30] text-[#E8EAED] border border-[#35383C]"
                              : "text-[#9CA3AF] hover:text-[#E8EAED]"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() => diagnosticsManager.clearExecutionLog()}
                      className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#E8EAED] hover:bg-[#292C30] cursor-pointer"
                    >
                      <Trash2 size={12} />
                      Clear Log
                    </button>
                  </div>

                  <div className="foundry-scroll-area overflow-x-auto max-h-64 overflow-y-auto border border-[#35383C] rounded-lg bg-[#17191C]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-[#17191C] z-10">
                        <tr className="border-b border-[#35383C] text-[11px] text-[#9CA3AF]">
                          <th className="py-2 px-3 font-medium">Time</th>
                          <th className="py-2 px-3 font-medium">Source → Target</th>
                          <th className="py-2 px-3 font-medium">Operation</th>
                          <th className="py-2 px-3 font-medium">Status</th>
                          <th className="py-2 px-3 font-medium text-right">Duration</th>
                          <th className="py-2 px-3 font-medium">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#35383C]">
                        {execLogs.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-4 px-3 text-center text-[#9CA3AF]">
                              No execution log records match this filter.
                            </td>
                          </tr>
                        ) : (
                          execLogs.map((log) => (
                            <tr key={log.id} className="hover:bg-[#222427]">
                              <td className="py-2 px-3 font-mono text-[11px] text-[#9CA3AF] tabular-nums whitespace-nowrap">
                                {formatTime(log.timestamp)}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-[#9CA3AF] whitespace-nowrap">
                                {log.source} → {log.target}
                              </td>
                              <td className="py-2 px-3 font-mono text-[#E8EAED] whitespace-nowrap">
                                {log.operation}
                              </td>
                              <td className="py-2 px-3">{renderBadge(log.status)}</td>
                              <td className="py-2 px-3 text-right font-mono text-[11px] text-[#9CA3AF] tabular-nums whitespace-nowrap">
                                {log.durationMs}ms
                              </td>
                              <td className="py-2 px-3 text-[11px] text-[#9CA3AF] max-w-xs truncate">
                                {log.error ? `${log.message} (${log.error})` : log.message}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
