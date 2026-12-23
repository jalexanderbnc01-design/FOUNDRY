/**
 * Foundry Stage 6 — MCP Integration Manager (Phase 54)
 * Model Context Protocol client, transports, discovery, tools, and security.
 */

export interface MCPServerConfig {
  serverId: string;
  name: string;
  transportType: "stdio" | "http";
  endpoint: string;
  enabled: boolean;
  connected: boolean;
  discoveredTools: string[];
}

class MCPIntegrationManagerService {
  private servers: Map<string, MCPServerConfig> = new Map();
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.registerDefaultServers();
  }

  private registerDefaultServers() {
    const defaultServers: MCPServerConfig[] = [
      {
        serverId: "mcp-filesystem",
        name: "Local Filesystem MCP",
        transportType: "stdio",
        endpoint: "npx -y @modelcontextprotocol/server-filesystem /workspace",
        enabled: false,
        connected: false,
        discoveredTools: ["read_file", "write_file", "list_directory"]
      },
      {
        serverId: "mcp-github",
        name: "GitHub MCP Server",
        transportType: "http",
        endpoint: "https://api.modelcontextprotocol.io/github",
        enabled: false,
        connected: false,
        discoveredTools: ["list_repositories", "get_issue", "create_pull_request"]
      }
    ];

    defaultServers.forEach((s) => this.servers.set(s.serverId, s));
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  public listServers(): MCPServerConfig[] {
    return Array.from(this.servers.values());
  }

  public toggleServer(serverId: string, enabled: boolean): void {
    const s = this.servers.get(serverId);
    if (s) {
      s.enabled = enabled;
      s.connected = enabled; // simulate connection
      this.notify();
    }
  }

  public addServer(config: MCPServerConfig): void {
    this.servers.set(config.serverId, config);
    this.notify();
  }
}

export const mcpIntegrationManager = new MCPIntegrationManagerService();
