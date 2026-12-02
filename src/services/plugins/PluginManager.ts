/**
 * Foundry Stage 6 — Plugin Manager (Phase 53)
 * Extensible plugins, manifests, lifecycle, permissions, and isolation.
 */

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  publisher: string;
  capabilities: string[];
  permissions: string[];
  enabled: boolean;
}

class PluginManagerService {
  private plugins: Map<string, PluginManifest> = new Map();
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.registerDefaultPlugins();
  }

  private registerDefaultPlugins() {
    const defaultPlugins: PluginManifest[] = [
      {
        id: "markdown-exporter",
        name: "Advanced Markdown Exporter",
        version: "1.2.0",
        description: "Export workspaces and canvas frames into formatted markdown reports",
        publisher: "Foundry Core Team",
        capabilities: ["export.markdown"],
        permissions: ["canvas:read", "knowledge:read"],
        enabled: true
      },
      {
        id: "latex-math-plugin",
        name: "LaTeX Formula Renderer",
        version: "1.0.4",
        description: "Render mathematical formulas natively in notes and documents",
        publisher: "Foundry Labs",
        capabilities: ["renderer.latex"],
        permissions: ["canvas:read"],
        enabled: true
      }
    ];

    defaultPlugins.forEach((p) => this.plugins.set(p.id, p));
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  public listPlugins(): PluginManifest[] {
    return Array.from(this.plugins.values());
  }

  public togglePlugin(id: string, enabled: boolean): void {
    const p = this.plugins.get(id);
    if (p) {
      p.enabled = enabled;
      this.notify();
    }
  }

  public installPlugin(manifest: PluginManifest): void {
    this.plugins.set(manifest.id, manifest);
    this.notify();
  }
}

export const pluginManager = new PluginManagerService();
