/**
 * Assistant MCP client (Phase 9H). Used by server-side assistants to read board context from the View Inspector.
 *
 *   - Connects to the local View Inspector endpoint with one assistant credential (`Bearer fia_...`).
 *   - Calls only the ten read tools. Any other tool name is refused here, before anything is sent.
 *   - Refuses any endpoint that is not on loopback, so a credential is never sent to another host.
 *   - Results are the student's own data and keep their `untrusted-data` marking. They are returned as data.
 *   - Holds the token in memory only. It is never logged and never placed in an error message.
 *
 * The Slate AI teacher generation service does not use this client yet. Connecting it to generation changes model
 * behaviour, so that needs a separate approval.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { TOOL_NAMES, type ToolName } from "../mcp/viewTools";

export const SLATE_AI_CLIENT_NAME = "slate-ai";

export interface AssistantClientConfig {
  /** For example http://127.0.0.1:3210. Must be a loopback address. */
  baseUrl: string;
  /** The assistant credential, `fia_...`. */
  token: string;
  /** Identifies the caller in the MCP handshake. Not a credential. */
  clientName: string;
}

export interface ToolOutcome {
  ok: boolean;
  tool: ToolName;
  /** The envelope returned by the server, with `trust: "untrusted-data"`. */
  envelope: Record<string, unknown>;
  isError: boolean;
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const READ_TOOLS = new Set<string>(TOOL_NAMES);

export function assertLoopbackBaseUrl(baseUrl: string): URL {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new TypeError("The assistant endpoint is not a valid URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new TypeError("The assistant endpoint must be http or https.");
  if (!LOOPBACK_HOSTS.has(url.hostname)) {
    throw new TypeError("The assistant endpoint must be a loopback address. A credential is never sent elsewhere.");
  }
  return url;
}

export class AssistantMcpClient {
  private constructor(private readonly client: Client) {}

  static async connect(config: AssistantClientConfig): Promise<AssistantMcpClient> {
    if (!config.token || !config.token.startsWith("fia_")) throw new TypeError("An assistant credential (fia_...) is required.");
    const url = assertLoopbackBaseUrl(config.baseUrl);
    const endpoint = new URL("/mcp", url);
    const client = new Client({ name: config.clientName, version: "9h" });
    await client.connect(
      new StreamableHTTPClientTransport(endpoint, {
        requestInit: { headers: { Authorization: `Bearer ${config.token}` } },
      })
    );
    return new AssistantMcpClient(client);
  }

  /** Calls one read tool. Refuses any other name locally. */
  async callReadTool(tool: string, args: Record<string, unknown> = {}): Promise<ToolOutcome> {
    if (!READ_TOOLS.has(tool)) throw new TypeError(`"${tool}" is not a read tool of the View Inspector.`);
    const result = (await this.client.callTool({ name: tool, arguments: args })) as {
      content?: Array<{ type: string; text?: string }>;
      isError?: boolean;
    };
    const text = result.content?.find((c) => c.type === "text")?.text ?? "{}";
    let envelope: Record<string, unknown> = {};
    try {
      envelope = JSON.parse(text) as Record<string, unknown>;
    } catch {
      envelope = { ok: false, code: "MALFORMED_RESPONSE" };
    }
    return { ok: envelope.ok === true, tool: tool as ToolName, envelope, isError: Boolean(result.isError) };
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}

/** Connects the Slate AI assistant identity. The name is fixed here so the audit line reads "slate-ai" correctly. */
export function connectSlateAi(baseUrl: string, token: string): Promise<AssistantMcpClient> {
  return AssistantMcpClient.connect({ baseUrl, token, clientName: SLATE_AI_CLIENT_NAME });
}
