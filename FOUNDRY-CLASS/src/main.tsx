import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { initSlateEduBridge } from "./lib/slateEduBridge";
import "./index.css";
import "./student-ui.css";
import "./spatial-glass.css";
import "./touch-targets.css";

createRoot(document.getElementById("root")!).render(<App />);

// CONNECT-01: join the Slate education ecosystem. No-ops safely when the app
// runs standalone (no Slate parent / API unreachable).
const eduBridge = initSlateEduBridge({
  appId: "foundry-class",
  // CONNECT-05: expose targeted reference packets to the existing Class UI.
  // Class persists only associations/preview metadata and never writes back to
  // FOUNDRY academic records.
  onPacket: (packet) => {
    try { window.dispatchEvent(new CustomEvent("slate-edu:packet", { detail: packet })); } catch { /* ignore */ }
  },
});
(window as unknown as { __slateEduBridge?: unknown }).__slateEduBridge = eduBridge;
eduBridge.connect();
