/**
 * Foundry Intelligent Spatial Workspace — WorkspaceToolRegistrations
 * Registers the 7 workspace.* AI tools using the existing AIToolDefinition
 * contract and approval pipeline.  All geometry is deterministic; Ollama
 * interprets natural-language intent only to select a mode/scope.
 */
import { AIToolDefinition, AIToolPermissionCategory } from "./types";
import { workspaceArrangementEngine, ArrangementMode, ArrangementScope } from "../workspace/WorkspaceArrangementEngine";
import { workspaceLayoutTransaction } from "../workspace/WorkspaceLayoutTransaction";
import { smartFitCalculator, FitMode } from "../workspace/SmartFitCalculator";
import { windowManager } from "../WindowManager";
import { canvasIntelligenceService } from "../canvas/CanvasIntelligenceService";
import { spatialContextManager } from "../canvas/SpatialContextManager";

const WRITE_CATEGORY: AIToolPermissionCategory = "create_modify";

const ARRANGEMENT_MODES: ArrangementMode[] = [
  "auto", "focus", "classroom", "research", "presentation", "balanced", "spatial", "custom",
];

const ARRANGEMENT_SCOPES: ArrangementScope[] = [
  "canvas_only", "windows_only", "workspace",
];

const FIT_MODES: FitMode[] = [
  "fit_all", "fit_selection", "fit_windows", "fit_content",
  "fit_active", "smart_fit", "restore_previous",
];

export function registerWorkspaceTools(tools: Map<string, AIToolDefinition>) {
  const reg = (def: AIToolDefinition) => tools.set(def.name, def);

  // ── 1. workspace.analyze_layout ─────────────────────────────────────────────
  reg({
    name: "workspace.analyze_layout",
    namespace: "workspace",
    description:
      "Analyze the current workspace: open windows (positions, sizes, roles), canvas objects, viewport, overlaps, and spatial relationships. Returns a JSON summary suitable for suggesting an arrangement.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        include_elements: {
          type: "boolean",
          description: "Include canvas element summary (default true)",
        },
      },
    },
    handler: (args) => {
      const adapter = canvasIntelligenceService.getAdapter();
      const elements = adapter?.getElements() ?? [];
      const viewport = adapter?.getViewport() ?? { x: 0, y: 0, zoom: 1 };
      const perspectiveMode = adapter?.getPerspectiveMode?.() ?? "2d";
      const windows = windowManager.getWindows().filter((w) => w.visible);

      const overlaps = spatialContextManager.detectOverlaps(
        elements.filter((e) => e.type !== "connector")
      );

      const windowSummary = windows.map((w) => ({
        windowId: w.windowId,
        appId: w.appId,
        title: w.title,
        position: w.position,
        size: w.size,
        state: w.state,
        focused: w.focused,
        zIndex: w.zIndex,
      }));

      const result: Record<string, unknown> = {
        windowCount: windows.length,
        windows: windowSummary,
        viewport,
        perspectiveMode,
        canvasOverlapCount: overlaps.length,
      };

      if (args.include_elements !== false) {
        result.elementCount = elements.length;
        result.elementTypes = [...new Set(elements.map((e) => e.type))];
        const bounds = spatialContextManager.getSelectionBounds(
          elements.filter((e) => e.type !== "connector")
        );
        result.canvasBounds = bounds;
      }

      return result;
    },
  });

  // ── 2. workspace.suggest_arrangement ────────────────────────────────────────
  reg({
    name: "workspace.suggest_arrangement",
    namespace: "workspace",
    description:
      "Suggest an arrangement mode and scope for the current workspace state based on open applications and canvas content. Returns a recommendation without applying it.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        intent: {
          type: "string",
          description: "Optional natural-language description of what you're trying to accomplish",
          maxLength: 300,
        },
      },
    },
    handler: (args) => {
      const windows = windowManager.getWindows().filter((w) => w.visible);
      const adapter = canvasIntelligenceService.getAdapter();
      const elements = adapter?.getElements() ?? [];

      const hasTeacher = windows.some(
        (w) => w.windowId.includes("education") || w.windowId.includes("teacher")
      );
      const hasVideo = windows.some(
        (w) => w.windowId.includes("youtube") || w.windowId.includes("video")
      );
      const hasDocuments = elements.some(
        (e) => e.type === "document-card" || e.type === "html"
      );

      let recommended: ArrangementMode = "balanced";
      let reason = "Even distribution for multiple windows";

      if (hasTeacher && windows.length >= 2) {
        recommended = "classroom";
        reason = "Education Controller detected; Classroom mode prominent teacher view";
      } else if (hasDocuments && windows.length >= 1) {
        recommended = "research";
        reason = "Document cards on canvas; Research mode gives canvas more space";
      } else if (hasVideo) {
        recommended = "focus";
        reason = "Video window detected; Focus mode maximizes it";
      } else if (windows.length <= 1) {
        recommended = "presentation";
        reason = "Single or no windows; Presentation gives full canvas space";
      }

      const intent = typeof args.intent === "string" ? args.intent.trim() : "";
      if (intent) {
        const lower = intent.toLowerCase();
        if (lower.includes("teach") || lower.includes("class")) {
          recommended = "classroom";
          reason = `Intent "${intent}" matches Classroom mode`;
        } else if (lower.includes("present") || lower.includes("slide")) {
          recommended = "presentation";
          reason = `Intent "${intent}" matches Presentation mode`;
        } else if (lower.includes("research") || lower.includes("document")) {
          recommended = "research";
          reason = `Intent "${intent}" matches Research mode`;
        } else if (lower.includes("focus") || lower.includes("single")) {
          recommended = "focus";
          reason = `Intent "${intent}" matches Focus mode`;
        } else if (lower.includes("even") || lower.includes("balance") || lower.includes("equal")) {
          recommended = "balanced";
          reason = `Intent "${intent}" matches Balanced mode`;
        } else if (lower.includes("3d") || lower.includes("depth") || lower.includes("spatial")) {
          recommended = "spatial";
          reason = `Intent "${intent}" matches Spatial mode`;
        }
      }

      return {
        recommended,
        reason,
        scope: "workspace" as ArrangementScope,
        availableModes: ARRANGEMENT_MODES,
        availableScopes: ARRANGEMENT_SCOPES,
        windowCount: windows.length,
        hasTeacher,
        hasVideo,
        hasDocuments,
      };
    },
  });

  // ── 3. workspace.apply_arrangement ──────────────────────────────────────────
  reg({
    name: "workspace.apply_arrangement",
    namespace: "workspace",
    description:
      "Apply an arrangement mode to position application windows and/or canvas objects. The operation is undoable via workspace undo.",
    category: WRITE_CATEGORY,
    available: true,
    inputSchema: {
      type: "object",
      required: ["mode"],
      properties: {
        mode: {
          type: "string",
          enum: ARRANGEMENT_MODES,
          description: "Arrangement mode to apply",
        },
        scope: {
          type: "string",
          enum: ARRANGEMENT_SCOPES,
          description: "What to arrange (default: workspace)",
        },
        intent: {
          type: "string",
          description: "Natural-language intent for custom mode",
          maxLength: 300,
        },
      },
    },
    handler: async (args) => {
      const mode = (args.mode as ArrangementMode) ?? "balanced";
      const scope = (args.scope as ArrangementScope) ?? "workspace";
      const result = await workspaceArrangementEngine.arrange(mode, scope, args.intent);
      return {
        applied: true,
        mode: result.mode,
        scope: result.scope,
        windowsArranged: result.windowPlacements.length,
        summary: result.summary,
        computeMs: result.computeMs,
        undoAvailable: workspaceLayoutTransaction.canUndo(),
      };
    },
  });

  // ── 4. workspace.smart_fit ──────────────────────────────────────────────────
  reg({
    name: "workspace.smart_fit",
    namespace: "workspace",
    description:
      "Adjust the canvas viewport to fit content using one of 7 smart-fit modes. Accounts for toolbars, navigation chrome, and 3D perspective.",
    category: WRITE_CATEGORY,
    available: true,
    inputSchema: {
      type: "object",
      required: ["mode"],
      properties: {
        mode: {
          type: "string",
          enum: FIT_MODES,
          description: "Fit mode to apply",
        },
      },
    },
    handler: async (args) => {
      const mode = (args.mode as FitMode) ?? "smart_fit";
      await smartFitCalculator.fit(mode);
      const adapter = canvasIntelligenceService.getAdapter();
      return {
        applied: true,
        mode,
        viewport: adapter?.getViewport(),
        hasPreviousView: smartFitCalculator.hasPreviousView(),
      };
    },
  });

  // ── 5. workspace.focus_application ──────────────────────────────────────────
  reg({
    name: "workspace.focus_application",
    namespace: "workspace",
    description:
      "Bring a specific application window to the foreground, expand it to a comfortable reading size, and move other windows aside.",
    category: WRITE_CATEGORY,
    available: true,
    inputSchema: {
      type: "object",
      required: ["windowId"],
      properties: {
        windowId: {
          type: "string",
          description: "The window ID to focus (from workspace.analyze_layout)",
          minLength: 1,
        },
        expand: {
          type: "boolean",
          description: "Expand the window to focus size (default true)",
        },
      },
    },
    handler: async (args) => {
      const win = windowManager.getWindow(args.windowId);
      if (!win) return { success: false, error: `Window "${args.windowId}" not found` };

      windowManager.focus(args.windowId);
      if (args.expand !== false) {
        const result = await workspaceArrangementEngine.arrange("focus", "windows_only");
        return { success: true, windowId: args.windowId, arrangementSummary: result.summary };
      }
      return { success: true, windowId: args.windowId };
    },
  });

  // ── 6. workspace.save_layout ─────────────────────────────────────────────────
  reg({
    name: "workspace.save_layout",
    namespace: "workspace",
    description:
      "Save the current workspace arrangement (window positions, sizes, viewport) with a name so it can be restored later.",
    category: WRITE_CATEGORY,
    available: true,
    inputSchema: {
      type: "object",
      required: ["name"],
      properties: {
        name: {
          type: "string",
          description: "A short label for this arrangement",
          minLength: 1,
          maxLength: 80,
        },
      },
    },
    handler: (args) => {
      const saved = workspaceArrangementEngine.saveCurrentArrangement(args.name);
      return {
        saved: true,
        id: saved.id,
        name: saved.name,
        savedAt: saved.savedAt,
      };
    },
  });

  // ── 7. workspace.restore_layout ──────────────────────────────────────────────
  reg({
    name: "workspace.restore_layout",
    namespace: "workspace",
    description:
      "Restore a previously saved workspace arrangement by its ID. Lists available saved arrangements if no ID is provided.",
    category: WRITE_CATEGORY,
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "ID of the saved arrangement to restore (omit to list available)",
        },
      },
    },
    handler: async (args) => {
      if (!args.id) {
        const saved = workspaceArrangementEngine.loadSavedArrangements();
        return {
          listed: true,
          arrangements: saved.map((s) => ({
            id: s.id,
            name: s.name,
            savedAt: s.savedAt,
          })),
        };
      }
      const restored = await workspaceArrangementEngine.restoreSavedArrangement(args.id);
      return { restored, id: args.id };
    },
  });
}
