/**
 * OriginalEmbeddedAppHost (UI-12A)
 * Losslessly hosts the full original embedded application HTML inside both
 * Unified FOUNDRY Glass Floating Windows and Canvas Interactive App Cards.
 *
 * Security & Protocol:
 * - Strictly validates event.source === iframeRef.current.contentWindow before
 *   serving any `foundry:study-bridge-req`.
 * - Allowlists only `google.*`, `academic.*`, and `sync.*` bridge operations.
 * - Executes bridge calls through the existing CommunicationBridge with the
 *   internal host handshake token — OAuth tokens never enter the iframe.
 * - Supports `enableGlassReskin` (default true) so Gate A (unmodified original)
 *   and Gate B (Glass-reskinned) parity can be verified side by side.
 */
import React, { useEffect, useMemo, useRef } from "react";
import { communicationBridge } from "../../services/CommunicationBridge";
import { googleOAuthManager } from "../../services/google/GoogleOAuthManager";
import { UI12A_RESKIN_CSS } from "./ui12aReskinStyles";

export interface OriginalEmbeddedAppHostProps {
  appId: string;
  html: string;
  title: string;
  courseId?: string;
  artifactId?: string;
  /** Optional custom CSS override (defaults to UI12A_RESKIN_CSS[appId]). */
  reskinCss?: string;
  /** Disable to inspect the unmodified Gate A original rendering. */
  enableGlassReskin?: boolean;
  /** Optional raw script injected just before </body> (e.g., default matrix theme or DB hydration). */
  extraBodyScript?: string;
  /** Optional extra head HTML injected before </head>. */
  extraHeadHtml?: string;
  /** Latest connected-dataflow envelope payload forwarded to the iframe via postMessage. */
  connectedPayload?: Record<string, unknown> | null;
  /** Whether pointer events pass into the iframe (false when in Canvas drag mode). */
  pointerEventsEnabled?: boolean;
  className?: string;
  /** Optional callback triggered when the iframe posts a custom message. */
  onIframeMessage?: (data: any) => void;
}

function buildInjectedHtml(
  rawHtml: string,
  opts: {
    reskinCss?: string;
    extraHeadHtml?: string;
    extraBodyScript?: string;
    appId: string;
  }
): string {
  let doc = rawHtml;
  const headAdditions: string[] = [];

  if (opts.extraHeadHtml) {
    headAdditions.push(opts.extraHeadHtml);
  }
  if (opts.reskinCss) {
    headAdditions.push(
      `<style id="foundry-ui12a-glass-reskin" data-app="${opts.appId}">\n${opts.reskinCss}\n</style>`
    );
  }

  if (headAdditions.length > 0) {
    const headBlock = headAdditions.join("\n");
    if (/<\/head>/i.test(doc)) {
      doc = doc.replace(/<\/head>/i, `${headBlock}\n</head>`);
    } else if (/<body/i.test(doc)) {
      doc = doc.replace(/<body/i, `${headBlock}\n<body`);
    } else {
      doc = `${headBlock}\n${doc}`;
    }
  }

  if (opts.extraBodyScript) {
    const scriptTag = `<script data-foundry-ui12a-hook="${opts.appId}">\n${opts.extraBodyScript}\n</script>`;
    if (/<\/body>/i.test(doc)) {
      doc = doc.replace(/<\/body>/i, `${scriptTag}\n</body>`);
    } else {
      doc = `${doc}\n${scriptTag}`;
    }
  }

  return doc;
}

function getGoogleStateSnapshot() {
  const state = googleOAuthManager.getState();
  const services = googleOAuthManager.getServiceAuthorizations();
  const diagnostics = googleOAuthManager.getLastDiagnostics();
  return {
    type: "foundry:google-state",
    state,
    connected: Boolean(state?.connected),
    email: state?.email || state?.accountEmail || null,
    name: state?.displayName || null,
    photoURL: state?.photoUrl || null,
    services,
    diagnostics,
  };
}

export const OriginalEmbeddedAppHost: React.FC<OriginalEmbeddedAppHostProps> = ({
  appId,
  html,
  title,
  courseId,
  artifactId,
  reskinCss,
  enableGlassReskin = true,
  extraBodyScript,
  extraHeadHtml,
  connectedPayload,
  pointerEventsEnabled = true,
  className = "",
  onIframeMessage,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const onIframeMessageRef = useRef(onIframeMessage);
  onIframeMessageRef.current = onIframeMessage;

  const effectiveReskin = enableGlassReskin
    ? reskinCss ?? UI12A_RESKIN_CSS[appId] ?? ""
    : "";

  const srcDoc = useMemo(
    () =>
      buildInjectedHtml(html, {
        appId,
        reskinCss: effectiveReskin,
        extraHeadHtml,
        extraBodyScript,
      }),
    [html, appId, effectiveReskin, extraHeadHtml, extraBodyScript]
  );

  // Wire secure study-bridge & Google Workspace state push
  useEffect(() => {
    const pushGoogleState = () => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      try {
        win.postMessage(getGoogleStateSnapshot(), "*");
      } catch {
        // Ignore detached iframe
      }
    };

    const unsubGoogle = googleOAuthManager.subscribe(() => {
      pushGoogleState();
    });

    const handleMessage = async (ev: MessageEvent) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || ev.source !== win) return;
      const d = ev.data;
      if (!d || typeof d !== "object") return;

      if (d.type === "foundry:study-bridge-ready") {
        pushGoogleState();
        if (courseId || artifactId) {
          try {
            win.postMessage(
              {
                type: "foundry:context",
                appId,
                courseId: courseId || null,
                artifactId: artifactId || null,
              },
              "*"
            );
          } catch {}
        }
        return;
      }

      if (d.type === "foundry:study-bridge-req" && d.reqId) {
        const op = String(d.op || "");
        if (
          !op.startsWith("google.") &&
          !op.startsWith("academic.") &&
          !op.startsWith("sync.")
        ) {
          try {
            win.postMessage(
              {
                type: "foundry:study-bridge-res",
                reqId: d.reqId,
                ok: false,
                error: `Blocked unauthorized bridge op: ${op}`,
              },
              "*"
            );
          } catch {}
          return;
        }

        try {
          const req = communicationBridge.createRequest({
            source: "foundry-host",
            target: "foundry-host",
            operation: op,
            payload: d.payload && typeof d.payload === "object" ? d.payload : {},
            handshakeToken: communicationBridge.getInternalHostToken(),
            timeoutMs: op.startsWith("google.") || op.startsWith("academic.") ? 90000 : 12000,
          });
          const res = await communicationBridge.send(req);
          if (
            op === "google.sync.run" ||
            op === "google.sign_in" ||
            op === "google.sign_out" ||
            op === "google.verify_connectivity"
          ) {
            pushGoogleState();
          }
          win.postMessage(
            {
              type: "foundry:study-bridge-res",
              reqId: d.reqId,
              ok: Boolean(res.success),
              data: res.success ? res.data : undefined,
              error: res.success ? undefined : res.error?.message || "Bridge operation failed",
            },
            "*"
          );
        } catch (err: any) {
          try {
            win.postMessage(
              {
                type: "foundry:study-bridge-res",
                reqId: d.reqId,
                ok: false,
                error: err?.message || "Operation failed",
              },
              "*"
            );
          } catch {}
        }
        return;
      }

      if (onIframeMessageRef.current) {
        onIframeMessageRef.current(d);
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      unsubGoogle();
    };
  }, [appId, courseId, artifactId]);

  // Forward connected-card dataflow payloads into the iframe
  useEffect(() => {
    if (!connectedPayload) return;
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        {
          type: "foundry:connected-data",
          appId,
          payload: connectedPayload,
        },
        "*"
      );
    } catch {}
  }, [connectedPayload, appId]);

  return (
    <div
      className={`relative flex-1 w-full h-full min-h-0 flex flex-col overflow-hidden bg-[#121419] ${className}`}
      data-ui12a-app={appId}
      data-ui12a-reskin={enableGlassReskin ? "glass" : "original"}
    >
      <iframe
        ref={iframeRef}
        title={title}
        srcDoc={srcDoc}
        sandbox="allow-scripts allow-forms allow-modals allow-downloads allow-same-origin allow-popups"
        className="flex-1 w-full h-full border-0 min-h-0 bg-transparent"
        style={{ pointerEvents: pointerEventsEnabled ? "auto" : "none" }}
      />
    </div>
  );
};
