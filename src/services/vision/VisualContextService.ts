/**
 * Foundry Stage 5 — Visual Context & Multimodal Canvas Service (Phase 41)
 * Inspects local Ollama model vision capabilities, captures object/selection/region
 * visual snapshots, and executes multimodal analysis strictly through local Ollama
 * (never silently routing to cloud models).
 */
import { BoardElement } from "../../types";
import { aiProviderManager } from "../ai/AIProviderManager";
import { canvasIntelligenceService } from "../canvas/CanvasIntelligenceService";
import { spatialContextManager } from "../canvas/SpatialContextManager";

export interface VisionCapabilityReport {
  connected: boolean;
  activeModel: string | null;
  activeModelSupportsVision: boolean;
  availableVisionModels: string[];
  limitationMessage?: string;
}

export interface VisualCaptureResult {
  captured: boolean;
  kind: "object" | "selection" | "region";
  bounds: { x: number; y: number; width: number; height: number };
  objectIds: string[];
  imageDataUrl?: string; // base64 PNG or image URL
  mimeType?: string;
  objectSummary: string;
}

function escapeXml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

class VisualContextServiceImpl {
  async checkVisionCapability(): Promise<VisionCapabilityReport> {
    const status = aiProviderManager.getStatus();
    const settings = aiProviderManager.getSettings();
    const models = aiProviderManager.getModels();
    const activeModel = settings.selectedModel || null;

    if (!status.connected) {
      return {
        connected: false,
        activeModel,
        activeModelSupportsVision: false,
        availableVisionModels: [],
        limitationMessage:
          "Ollama is not connected. Local vision analysis requires a connected Ollama server with a vision-capable model (e.g. qwen2.5vl, llama3.2-vision, llava).",
      };
    }

    const availableVisionModels: string[] = [];
    for (const m of models) {
      let supportsVision = Boolean(m.supportsVision);
      if (m.supportsVision === undefined) {
        const cached = aiProviderManager.getCachedModelCapabilities(m.name);
        if (cached) {
          supportsVision = cached.supportsVision;
        } else {
          try {
            const inspected = await aiProviderManager.inspectModel(m.name);
            supportsVision = Boolean(inspected.supportsVision);
          } catch {
            supportsVision = false;
          }
        }
      }
      if (supportsVision) {
        availableVisionModels.push(m.name);
      }
    }

    const activeSupportsVision = activeModel ? availableVisionModels.includes(activeModel) : false;

    let limitationMessage: string | undefined;
    if (!activeModel) {
      limitationMessage = "No Ollama model is currently selected.";
    } else if (!activeSupportsVision) {
      limitationMessage =
        availableVisionModels.length > 0
          ? `Active model "${activeModel}" does not advertise vision capability. Switch to a local vision model (${availableVisionModels.join(", ")}) to analyze canvas images.`
          : `Active model "${activeModel}" is text-only and no local vision-capable Ollama models were detected via /api/tags + /api/show. Install one (e.g. \`ollama pull llama3.2-vision\` or \`ollama pull llava\`) for visual inspection. Foundry will not route data to cloud services.`;
    }

    return {
      connected: true,
      activeModel,
      activeModelSupportsVision: activeSupportsVision,
      availableVisionModels,
      limitationMessage,
    };
  }

  private async renderElementsToPngDataUrl(
    elements: BoardElement[],
    bounds: { x: number; y: number; width: number; height: number }
  ): Promise<{ dataUrl?: string; mimeType?: string }> {
    // If single image element with an imageUrl, return directly when safe
    if (elements.length === 1 && elements[0].type === "image" && elements[0].imageUrl) {
      return { dataUrl: elements[0].imageUrl, mimeType: "image/png" };
    }

    if (typeof document === "undefined") {
      return {};
    }

    const pad = 24;
    const w = Math.min(1024, Math.max(240, Math.round(bounds.width + pad * 2)));
    const h = Math.min(768, Math.max(160, Math.round(bounds.height + pad * 2)));
    const scale = Math.min(
      (w - pad * 2) / Math.max(1, bounds.width),
      (h - pad * 2) / Math.max(1, bounds.height),
      1.5
    );

    const svgItems = elements
      .slice(0, 80)
      .map((el) => {
        const rx = Math.round((el.x - bounds.x) * scale + pad);
        const ry = Math.round((el.y - bounds.y) * scale + pad);
        const rw = Math.max(20, Math.round((el.width || 160) * scale));
        const rh = Math.max(16, Math.round((el.height || 80) * scale));
        const fill = escapeXml(el.backgroundColor || el.color || (el.type === "sticky" ? "#fef08a" : "#1e293b"));
        const stroke = escapeXml(el.strokeColor || "#64748b");
        const label = escapeXml((el.title || el.content || el.type).slice(0, 48));
        return `<g>
          <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.5" />
          <text x="${rx + 8}" y="${ry + 18}" fill="#e2e8f0" font-family="sans-serif" font-size="11">${label}</text>
        </g>`;
      })
      .join("\n");

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <rect width="100%" height="100%" fill="#0b0d0f" />
      ${svgItems}
    </svg>`;

    try {
      const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      const pngUrl = await new Promise<string | undefined>((resolve) => {
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(img, 0, 0, w, h);
              resolve(canvas.toDataURL("image/png"));
            } else {
              resolve(undefined);
            }
          } catch {
            resolve(undefined);
          } finally {
            URL.revokeObjectURL(url);
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          resolve(undefined);
        };
        img.src = url;
      });
      if (pngUrl) {
        return { dataUrl: pngUrl, mimeType: "image/png" };
      }
    } catch {}

    return {
      dataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
      mimeType: "image/svg+xml",
    };
  }

  async captureObjectVisual(objectId: string): Promise<VisualCaptureResult> {
    const els = canvasIntelligenceService.getAdapter()?.getElements() || [];
    const target = els.find((e) => e.id === objectId);
    if (!target) {
      return {
        captured: false,
        kind: "object",
        bounds: { x: 0, y: 0, width: 0, height: 0 },
        objectIds: [],
        objectSummary: `Object "${objectId}" not found.`,
      };
    }
    const b = spatialContextManager.getBounds(target);
    const rendered = await this.renderElementsToPngDataUrl([target], b);
    return {
      captured: true,
      kind: "object",
      bounds: { x: b.x, y: b.y, width: b.width, height: b.height },
      objectIds: [target.id],
      imageDataUrl: rendered.dataUrl,
      mimeType: rendered.mimeType,
      objectSummary: `${target.type} "${target.title || target.id}" (${Math.round(b.width)}x${Math.round(b.height)})`,
    };
  }

  async captureSelectionVisual(): Promise<VisualCaptureResult> {
    const adapter = canvasIntelligenceService.getAdapter();
    const els = adapter?.getElements() || [];
    const selIds = adapter?.getSelectedIds() || [];
    const targets = selIds.length > 0 ? els.filter((e) => selIds.includes(e.id)) : els.slice(0, 20);
    if (targets.length === 0) {
      return {
        captured: false,
        kind: "selection",
        bounds: { x: 0, y: 0, width: 0, height: 0 },
        objectIds: [],
        objectSummary: "No canvas objects selected or visible.",
      };
    }
    const b = spatialContextManager.getSelectionBounds(targets)!;
    const rendered = await this.renderElementsToPngDataUrl(targets, b);
    return {
      captured: true,
      kind: "selection",
      bounds: { x: b.x, y: b.y, width: b.width, height: b.height },
      objectIds: targets.map((t) => t.id),
      imageDataUrl: rendered.dataUrl,
      mimeType: rendered.mimeType,
      objectSummary: `Captured ${targets.length} object(s) within ${Math.round(b.width)}x${Math.round(b.height)} bounds.`,
    };
  }

  async captureRegionVisual(region: {
    x: number;
    y: number;
    width: number;
    height: number;
  }): Promise<VisualCaptureResult> {
    canvasIntelligenceService.assertValidRect(region.x, region.y, region.width, region.height);
    const els = canvasIntelligenceService.getAdapter()?.getElements() || [];
    const inside = els.filter((el) => {
      const b = spatialContextManager.getBounds(el);
      return !(
        b.right < region.x ||
        b.x > region.x + region.width ||
        b.bottom < region.y ||
        b.y > region.y + region.height
      );
    });
    const rendered = await this.renderElementsToPngDataUrl(inside, region);
    return {
      captured: true,
      kind: "region",
      bounds: region,
      objectIds: inside.map((e) => e.id),
      imageDataUrl: rendered.dataUrl,
      mimeType: rendered.mimeType,
      objectSummary: `Captured region (${Math.round(region.x)},${Math.round(region.y)} ${Math.round(region.width)}x${Math.round(region.height)}) containing ${inside.length} object(s).`,
    };
  }

  async analyzeCapture(params: {
    capture: VisualCaptureResult;
    prompt: string;
    preferredModel?: string;
  }): Promise<{
    ok: boolean;
    usedVisionModel: boolean;
    model: string | null;
    analysis: string;
    capabilityReport: VisionCapabilityReport;
  }> {
    const cap = await this.checkVisionCapability();
    const targetModel =
      params.preferredModel && cap.availableVisionModels.includes(params.preferredModel)
        ? params.preferredModel
        : cap.activeModelSupportsVision
        ? cap.activeModel
        : cap.availableVisionModels[0] || null;

    if (!cap.connected || !targetModel || !params.capture.imageDataUrl) {
      return {
        ok: false,
        usedVisionModel: false,
        model: cap.activeModel,
        analysis:
          cap.limitationMessage ||
          "Visual capture cannot be processed by a multimodal model because no local vision model is active.",
        capabilityReport: cap,
      };
    }

    // Strip data URI prefix to raw base64 for Ollama's images array if PNG/JPEG
    const dataUrl = params.capture.imageDataUrl;
    const base64Match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (!base64Match) {
      return {
        ok: false,
        usedVisionModel: false,
        model: targetModel,
        analysis:
          "Captured raster image is not in PNG/JPEG base64 format supported by Ollama vision models.",
        capabilityReport: cap,
      };
    }

    const base64Image = base64Match[2];
    const adapter = aiProviderManager.getAdapter();
    const settings = aiProviderManager.getSettings();
    let fullText = "";

    const ctrl = new AbortController();
    await adapter.streamChat(
      {
        requestId: `vis_${Date.now()}`,
        conversationId: "vision_probe",
        model: targetModel,
        messages: [
          {
            role: "user",
            content: `${params.prompt}\n\nVisual context metadata: ${params.capture.objectSummary}`,
            images: [base64Image],
          } as any,
        ],
        settings,
      },
      {
        onChunk: (chunk) => {
          fullText += chunk;
        },
        onError: (err) => {
          fullText = `Vision request failed (${err.code}): ${err.message}`;
        },
      },
      ctrl.signal
    );

    return {
      ok: Boolean(fullText && !fullText.startsWith("Vision request failed")),
      usedVisionModel: true,
      model: targetModel,
      analysis: fullText || "No response returned from vision model.",
      capabilityReport: cap,
    };
  }
}

export const visualContextService = new VisualContextServiceImpl();
