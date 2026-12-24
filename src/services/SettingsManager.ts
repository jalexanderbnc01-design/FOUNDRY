/**
 * Foundry Centralized Settings Manager (Stage 1 Extended)
 */
import { persistenceManager, STORAGE_KEYS } from "./PersistenceManager";

export interface FoundrySettings {
  general: {
    workspaceName: string;
    autoSave: boolean;
    soundEffects: boolean;
  };
  appearance: {
    themeMode: "dark" | "light" | "system";
    uiScale: number;
    reducedMotion: boolean;
    reducedTransparency: boolean;
  };
  wallpaper: {
    mode: "clean" | "soft" | "visible";
    sourceId: string;
    customMediaId: string | null;
    customMediaName: string | null;
    customMediaType: "image" | "video" | null;
    brightness: number;
    blur: number;
    position: "cover" | "contain" | "center";
    gridVisible: boolean;
    gridOpacity: number;
  };
  canvas: {
    defaultZoom: number;
    gridDotSpacing: number;
    snappingSensitivity: number;
    smartGuides: boolean;
  };
  navigation: {
    panSpeed: number;
    zoomSpeed: number;
    invertScroll: boolean;
  };
  drawing: {
    pressureSensitivity: boolean;
    defaultBrushSize: number;
    smoothingLevel: number;
  };
  windowManagement: {
    snapToEdges: boolean;
    cascadeOnOpen: boolean;
    rememberPositions: boolean;
    // UI-STD-001 Phase 7 — layout management toggles.
    restoreViewport: boolean;
    rememberDisplaySizes: boolean;
    companionGap: number;
    defaultControllerWidth: number;
    defaultControllerHeight: number;
  };
  // UI-STD-001 Phase 8 — autosave, recovery and checkpoint preferences.
  saveRecovery: {
    autosave: boolean;
    saveIntervalSeconds: number;
    saveAfterInteractions: boolean;
    saveBeforeBoardSwitch: boolean;
    restoreLastSession: boolean;
    recoveryDrafts: boolean;
    automaticCheckpoints: boolean;
    checkpointIntervalMinutes: number;
    checkpointRetention: number;
  };
  htmlEngine: {
    sandboxIsolation: boolean;
    allowScripts: boolean;
    defaultCardWidth: number;
    defaultCardHeight: number;
  };
  storage: {
    persistenceDriver: "localStorage" | "indexedDb" | "cloud";
    autoBackupIntervalMinutes: number;
  };
  collaboration: {
    showCursors: boolean;
    showLaserTrails: boolean;
    presencePollingRateMs: number;
  };
  permissions: {
    allowGuestEdits: boolean;
    requireApprovalForHtml: boolean;
  };
  integrations: {
    geminiAiEnabled: boolean;
    webhookUrl: string;
  };
  canvasIntelligence: {
    defaultScope: "auto" | "selection" | "visible" | "frame" | "group" | "course" | "workspace" | "all";
    confirmMultiObjectMutations: boolean;
    showSelectionToolbar: boolean;
    autoSuggestConnections: boolean;
  };
  intelligentLayouts: {
    defaultGap: number;
    previewBeforeApply: boolean;
    respectLockedObjects: boolean;
  };
  interactiveApps: {
    maxActiveInstances: number;
    defaultStartExpanded: boolean;
    suspendOffscreen: boolean;
  };
  visualIntelligence: {
    enableVisionAnalysis: boolean;
    preferLocalVisionModel: boolean;
  };
  // Phase 5 — document-card synchronization preferences. Intervals reuse the
  // Slate host's own Notion cache window (NOTION_CACHE_TTL_SECONDS, default 5m)
  // so polling never outpaces the provider cache.
  documentSync: {
    autoRefresh: boolean;
    refreshOnBoardOpen: boolean;
    refreshIntervalMinutes: number;
  };
}

class SettingsManagerService {
  private settings: FoundrySettings = {
    general: { workspaceName: "Foundry Workspace", autoSave: true, soundEffects: false },
    appearance: { themeMode: "dark", uiScale: 1.0, reducedMotion: false, reducedTransparency: false },
    wallpaper: {
      mode: "clean",
      sourceId: "henrik-donnestad",
      customMediaId: null,
      customMediaName: null,
      customMediaType: null,
      brightness: 0.72,
      blur: 14,
      position: "cover",
      gridVisible: true,
      gridOpacity: 0.65,
    },
    canvas: { defaultZoom: 1.0, gridDotSpacing: 24, snappingSensitivity: 10, smartGuides: true },
    navigation: { panSpeed: 1.0, zoomSpeed: 1.15, invertScroll: false },
    drawing: { pressureSensitivity: true, defaultBrushSize: 4, smoothingLevel: 2.0 },
    windowManagement: {
      snapToEdges: true,
      cascadeOnOpen: true,
      rememberPositions: true,
      restoreViewport: true,
      rememberDisplaySizes: true,
      companionGap: 24,
      defaultControllerWidth: 600,
      defaultControllerHeight: 330,
    },
    saveRecovery: {
      autosave: true,
      saveIntervalSeconds: 30,
      saveAfterInteractions: true,
      saveBeforeBoardSwitch: true,
      restoreLastSession: true,
      recoveryDrafts: true,
      automaticCheckpoints: true,
      checkpointIntervalMinutes: 15,
      checkpointRetention: 20,
    },
    htmlEngine: { sandboxIsolation: true, allowScripts: true, defaultCardWidth: 440, defaultCardHeight: 320 },
    storage: { persistenceDriver: "localStorage", autoBackupIntervalMinutes: 5 },
    collaboration: { showCursors: true, showLaserTrails: true, presencePollingRateMs: 1000 },
    permissions: { allowGuestEdits: true, requireApprovalForHtml: false },
    integrations: { geminiAiEnabled: true, webhookUrl: "" },
    canvasIntelligence: {
      defaultScope: "auto",
      confirmMultiObjectMutations: true,
      showSelectionToolbar: true,
      autoSuggestConnections: true,
    },
    intelligentLayouts: {
      defaultGap: 24,
      previewBeforeApply: true,
      respectLockedObjects: true,
    },
    interactiveApps: {
      maxActiveInstances: 8,
      defaultStartExpanded: false,
      suspendOffscreen: true,
    },
    visualIntelligence: {
      enableVisionAnalysis: true,
      preferLocalVisionModel: true,
    },
    documentSync: {
      autoRefresh: true,
      refreshOnBoardOpen: true,
      refreshIntervalMinutes: 5,
    },
  };

  private listeners: Set<(settings: FoundrySettings) => void> = new Set();

  constructor() {
    this.load();
  }

  load() {
    try {
      const parsed = persistenceManager.getJson<Partial<FoundrySettings>>(STORAGE_KEYS.SETTINGS);
      if (parsed) {
        this.settings = {
          ...this.settings,
          ...parsed,
          general: { ...this.settings.general, ...(parsed.general || {}) },
          appearance: { ...this.settings.appearance, ...(parsed.appearance || {}) },
          wallpaper: { ...this.settings.wallpaper, ...(parsed.wallpaper || {}) },
          canvas: { ...this.settings.canvas, ...(parsed.canvas || {}) },
          navigation: { ...this.settings.navigation, ...(parsed.navigation || {}) },
          drawing: { ...this.settings.drawing, ...(parsed.drawing || {}) },
          windowManagement: { ...this.settings.windowManagement, ...(parsed.windowManagement || {}) },
          saveRecovery: { ...this.settings.saveRecovery, ...(parsed.saveRecovery || {}) },
          htmlEngine: { ...this.settings.htmlEngine, ...(parsed.htmlEngine || {}) },
          storage: { ...this.settings.storage, ...(parsed.storage || {}) },
          collaboration: { ...this.settings.collaboration, ...(parsed.collaboration || {}) },
          permissions: { ...this.settings.permissions, ...(parsed.permissions || {}) },
          integrations: { ...this.settings.integrations, ...(parsed.integrations || {}) },
          canvasIntelligence: { ...this.settings.canvasIntelligence, ...(parsed.canvasIntelligence || {}) },
          intelligentLayouts: { ...this.settings.intelligentLayouts, ...(parsed.intelligentLayouts || {}) },
          interactiveApps: { ...this.settings.interactiveApps, ...(parsed.interactiveApps || {}) },
          visualIntelligence: { ...this.settings.visualIntelligence, ...(parsed.visualIntelligence || {}) },
          documentSync: { ...this.settings.documentSync, ...(parsed.documentSync || {}) },
        };
      }
    } catch (e) {
      console.error("Failed to load Foundry settings:", e);
    }
  }

  save() {
    try {
      persistenceManager.setJson(STORAGE_KEYS.SETTINGS, this.settings);
    } catch (e) {
      console.error("Failed to save Foundry settings:", e);
    }
  }

  getSettings(): FoundrySettings {
    return JSON.parse(JSON.stringify(this.settings));
  }

  updateCategory<K extends keyof FoundrySettings>(category: K, values: Partial<FoundrySettings[K]>) {
    if (this.settings[category]) {
      this.settings[category] = { ...this.settings[category], ...values };
      this.save();
      const snapshot = this.getSettings();
      this.listeners.forEach((l) => l(snapshot));
    }
  }

  subscribe(listener: (settings: FoundrySettings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const settingsManager = new SettingsManagerService();
