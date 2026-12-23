import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import "../student-ui.css";
import "../spatial-glass.css";
import "../touch-targets.css";
import {
  DELEGATION_SCHEMA_VERSION,
  validateDelegation,
  type DelegationRequest,
} from "../lib/delegationContract";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { initSlateEduBridge } from "../lib/slateEduBridge";
import { setPackageStudyContext } from "../lib/packageStudyContext";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Pages — Workspace" },
      { name: "description", content: "A calm workspace for notes and pages." },
      { name: "author", content: "Lovable" },
      { property: "og:title", content: "Pages — Workspace" },
      { property: "og:description", content: "A calm workspace for notes and pages." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  // CONNECT-01: join the Slate education ecosystem (client-only; safe in SSR
  // because effects never run on the server and the bridge guards window use).
  // CONNECT-02: also mirror the shared education context locally so pages can
  // associate notes with the active course/class/lesson selection.
  useEffect(() => {
    const bridge = initSlateEduBridge({
      appId: "foundry-notebook",
      // CONNECT-04: surface non-context SLATE_EDU_* packets (e.g.
      // SLATE_EDU_OPEN_NOTEBOOK) as window events for Workspace to handle.
      onPacket: (packet) => {
        try {
          window.dispatchEvent(new CustomEvent("slate-edu:packet", { detail: packet }));
          const envelope = packet as {
            type?: string;
            payload?: { request?: Partial<DelegationRequest> };
            sourceAppId?: string;
          };
          const request = envelope.payload?.request;
          if (
            envelope.type === "FOUNDRY_EDU_DELEGATION" &&
            request &&
            validateDelegation(request).length === 0 &&
            request.targetAgent === "foundry-notebook" &&
            envelope.sourceAppId === request.requestingApplication
          ) {
            // Phase 5: remember the package/lesson scope of accepted
            // delegations so meaningful Notebook actions can be reported as
            // objective-linked learning evidence (identifiers only).
            if (request.packageId && typeof request.packageRevision === "number" && request.context) {
              setPackageStudyContext({
                packageId: request.packageId,
                packageRevision: request.packageRevision,
                courseId: request.context.courseId,
                moduleId: request.context.moduleId,
                chapterId: request.context.chapterId,
                lessonId: request.context.lessonId,
                receivedAt: new Date().toISOString(),
              });
            }
            bridge.send(
              "FOUNDRY_EDU_DELEGATION_ACK",
              {
                schemaVersion: DELEGATION_SCHEMA_VERSION,
                requestId: request.delegationId,
                correlationId: request.correlationId,
                respondingApplication: "foundry-notebook",
                executionStatus: "received",
                destinationInterface: "workspace",
                contextRevision: bridge.context?.revision,
                timestamp: new Date().toISOString(),
                retryEligible: false,
              },
              envelope.sourceAppId,
            );
          }
        } catch {
          /* ignore */
        }
      },
    });
    (window as unknown as { __slateEduBridge?: unknown }).__slateEduBridge = bridge;
    bridge.connect();

    const w = window as unknown as { __slateEduContext?: unknown };
    const persist = (context: unknown) => {
      w.__slateEduContext = context ?? null;
      try {
        if (context) localStorage.setItem("foundry-notebook:edu-context", JSON.stringify(context));
      } catch {
        /* storage unavailable — context stays in memory only */
      }
    };
    persist(bridge.context);
    const onContext = (event: Event) => {
      persist((event as CustomEvent).detail?.context);
    };
    window.addEventListener("slate-edu:context", onContext);
    return () => window.removeEventListener("slate-edu:context", onContext);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
