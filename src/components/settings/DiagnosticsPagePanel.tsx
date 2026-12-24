import React from "react";
import { BridgeSettingsPanel } from "./BridgeSettingsPanel";
import { DiagnosticsSettingsPanel } from "./DiagnosticsSettingsPanel";

// Combined panel for the education settings `diagnostics` page — merges the
// system modal's `bridge` and `diagnostics` tabs into one scrollable surface.
export const DiagnosticsPagePanel: React.FC = () => (
  <div className="space-y-8">
    <BridgeSettingsPanel />
    <div className="border-t border-[var(--su-border)] pt-6">
      <DiagnosticsSettingsPanel />
    </div>
  </div>
);

export default DiagnosticsPagePanel;
