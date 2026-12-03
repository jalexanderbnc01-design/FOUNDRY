import React from "react";
import { Box } from "lucide-react";
import type { TiltMode } from "../hooks/useWindowTilt";

interface WindowTilt3DButtonProps {
  mode: TiltMode;
  onToggle: () => void;
  /** Pass true for dark window chrome (default), false for light */
  isDarkMode?: boolean;
}

export const WindowTilt3DButton: React.FC<WindowTilt3DButtonProps> = ({
  mode,
  onToggle,
  isDarkMode = true,
}) => {
  const active = mode === "3d-tilt";
  return (
    <button
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      title={
        active
          ? "3D Tilt active — click to return to Flat mode"
          : "Enable 3D Tilt (follows canvas perspective)"
      }
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: 28,
        height: 28,
        borderRadius: 6,
        border: `1px solid ${
          active
            ? "rgba(85,124,123,0.6)"
            : isDarkMode
            ? "rgba(255,255,255,0.08)"
            : "rgba(0,0,0,0.12)"
        }`,
        background: active
          ? "rgba(57,229,140,0.12)"
          : "transparent",
        color: active
          ? "#39E58C"
          : isDarkMode
          ? "#8B929C"
          : "#6B6350",
        cursor: "pointer",
        transition: "all 0.15s ease",
        flexShrink: 0,
      }}
    >
      <Box size={12} strokeWidth={active ? 2.5 : 1.75} />
    </button>
  );
};
