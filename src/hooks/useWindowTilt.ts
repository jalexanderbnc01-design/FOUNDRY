import { useState, useEffect, useCallback } from "react";
import type React from "react";

export type TiltMode = "flat" | "3d-tilt";

export interface CameraAngle {
  pitch: number;
  yaw: number;
  is3D: boolean;
}

// Module-level flag so new hook instances start with the correct global setting
let _globalTiltWindowsEnabled = true;

export function setGlobalTiltWindowsEnabled(enabled: boolean) {
  _globalTiltWindowsEnabled = enabled;
  document.dispatchEvent(
    new CustomEvent("foundry:tilt-windows-change", { detail: { enabled } })
  );
}

export function getGlobalTiltWindowsEnabled() {
  return _globalTiltWindowsEnabled;
}

function loadMode(id: string): TiltMode {
  try {
    const v = localStorage.getItem(`foundry-tilt-mode-${id}`);
    if (v === "3d-tilt") return "3d-tilt";
  } catch {}
  return "flat";
}

function saveMode(id: string, mode: TiltMode) {
  try {
    localStorage.setItem(`foundry-tilt-mode-${id}`, mode);
  } catch {}
}

export function useWindowTilt(windowId: string) {
  const [mode, setMode] = useState<TiltMode>(() => loadMode(windowId));
  const [camera, setCamera] = useState<CameraAngle>({ pitch: 0, yaw: 0, is3D: false });
  const [focusMode, setFocusMode] = useState(false);
  const [tiltWindowsEnabled, setTiltWindowsEnabled] = useState(_globalTiltWindowsEnabled);

  useEffect(() => {
    const onCamera = (e: Event) => {
      const { pitch, yaw, is3D } = (e as CustomEvent<CameraAngle>).detail;
      setCamera({ pitch, yaw, is3D });
    };
    const onTiltWindows = (e: Event) => {
      const enabled = (e as CustomEvent<{ enabled: boolean }>).detail.enabled;
      setTiltWindowsEnabled(enabled);
      _globalTiltWindowsEnabled = enabled;
    };
    document.addEventListener("foundry:camera-change", onCamera);
    document.addEventListener("foundry:tilt-windows-change", onTiltWindows);
    return () => {
      document.removeEventListener("foundry:camera-change", onCamera);
      document.removeEventListener("foundry:tilt-windows-change", onTiltWindows);
    };
  }, []);

  const shouldTilt = mode === "3d-tilt" && camera.is3D && tiltWindowsEnabled && !focusMode;

  const tiltStyle: React.CSSProperties = {
    transform: shouldTilt
      ? `perspective(1400px) rotateX(${camera.pitch}deg) rotateZ(${camera.yaw}deg)`
      : undefined,
    transformOrigin: "center top",
    transition: "transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
    willChange: shouldTilt ? "transform" : undefined,
  };

  const toggleMode = useCallback(() => {
    setMode((prev) => {
      const next: TiltMode = prev === "flat" ? "3d-tilt" : "flat";
      saveMode(windowId, next);
      return next;
    });
  }, [windowId]);

  return {
    mode,
    toggleMode,
    tiltStyle,
    shouldTilt,
    camera,
    focusMode,
    setFocusMode,
    tiltWindowsEnabled,
  };
}
