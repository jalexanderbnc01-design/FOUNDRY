import React, { useEffect, useRef } from "react";
import surveyEnginePanelHtml from "../../embedded/survey-engine-panel.html?raw";
import studentUiCssRaw from "../../styles/student-ui.css?raw";
import spatialGlassCssRaw from "../../styles/spatial-glass.css?raw";

const surveyPanelSrcDoc = surveyEnginePanelHtml.replace(
  "</head>",
  `<style id='sg-spatial'>${studentUiCssRaw}\n${spatialGlassCssRaw}</style></head>`
);

export interface SurveyEngineWorkspaceProps {
  pointerEventsEnabled?: boolean;
}

export const SurveyEngineWorkspace: React.FC<SurveyEngineWorkspaceProps> = ({
  pointerEventsEnabled = true,
}) => {
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    const forwardConnectedData = (event: MessageEvent) => {
      if (event.data?.type !== "foundry:connected-data") return;
      frameRef.current?.contentWindow?.postMessage(event.data, "*");
    };
    window.addEventListener("message", forwardConnectedData);
    return () => window.removeEventListener("message", forwardConnectedData);
  }, []);

  return (
    <iframe
      ref={frameRef}
      title="Survey Engine Panel"
      srcDoc={surveyPanelSrcDoc}
      sandbox="allow-scripts allow-forms allow-modals allow-downloads"
      className="w-full h-full flex-1 border-0 bg-transparent"
      style={{
        background: "transparent",
        colorScheme: "normal",
        pointerEvents: pointerEventsEnabled ? "auto" : "none",
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    />
  );
};
