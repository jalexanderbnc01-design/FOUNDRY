import React, { useEffect, useRef, useState } from "react";
import { FoundrySettings } from "../services/SettingsManager";
import { findWallpaperPreset, loadCustomWallpaperUrl } from "../data/wallpapers";

interface CanvasWallpaperLayerProps {
  wallpaper: FoundrySettings["wallpaper"];
  reducedMotion: boolean;
  isDarkMode: boolean;
}

/**
 * Renders the behind-canvas wallpaper atmosphere without interfering with
 * canvas pointers, zooming, panning, or card readability.
 */
export const CanvasWallpaperLayer: React.FC<CanvasWallpaperLayerProps> = ({
  wallpaper,
  reducedMotion,
  isDarkMode,
}) => {
  const [customUrl, setCustomUrl] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let revokedUrl: string | null = null;
    let active = true;
    if (wallpaper.sourceId === "custom" && wallpaper.customMediaId) {
      loadCustomWallpaperUrl(wallpaper.customMediaId).then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        revokedUrl = url;
        setCustomUrl(url);
      });
    } else {
      setCustomUrl(null);
    }
    return () => {
      active = false;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [wallpaper.sourceId, wallpaper.customMediaId]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (reducedMotion || wallpaper.mode === "clean") {
      v.pause();
    } else {
      v.play().catch(() => {});
    }
  }, [reducedMotion, wallpaper.mode, customUrl]);

  if (wallpaper.mode === "clean") {
    return null;
  }

  const preset = findWallpaperPreset(wallpaper.sourceId);
  const isCustom = wallpaper.sourceId === "custom" && customUrl;
  const isSoft = wallpaper.mode === "soft";

  // Calibrated blur & brightness per mode while respecting user slider choices
  const effectiveBlur = isSoft ? Math.max(12, wallpaper.blur) : wallpaper.blur;
  const effectiveBrightness = isSoft
    ? Math.min(wallpaper.brightness, isDarkMode ? 0.65 : 1.05)
    : wallpaper.brightness;

  const objectFit: React.CSSProperties["objectFit"] =
    wallpaper.position === "contain"
      ? "contain"
      : wallpaper.position === "center"
      ? "none"
      : "cover";

  const mediaStyle: React.CSSProperties = {
    objectFit,
    objectPosition: "center",
    filter: `blur(${effectiveBlur}px) brightness(${effectiveBrightness})`,
    transform: effectiveBlur > 0 ? "scale(1.06)" : undefined,
    opacity: isSoft ? (isDarkMode ? 0.45 : 0.36) : isDarkMode ? 0.78 : 0.68,
    transition: reducedMotion ? "none" : "opacity 220ms ease, filter 180ms ease",
  };

  // Contrast veil ensures long study sessions stay calm and readable over any image
  const veilStyle: React.CSSProperties = isDarkMode
    ? {
        background: isSoft
          ? "rgba(11, 13, 16, 0.56)"
          : "rgba(11, 13, 16, 0.28)",
      }
    : {
        background: isSoft
          ? "rgba(244, 245, 247, 0.62)"
          : "rgba(244, 245, 247, 0.30)",
      };

  return (
    <div
      aria-hidden="true"
      data-foundry-wallpaper-layer={wallpaper.mode}
      className="absolute inset-0 pointer-events-none overflow-hidden select-none z-0"
    >
      {isCustom ? (
        wallpaper.customMediaType === "video" ? (
          <video
            ref={videoRef}
            src={customUrl}
            muted
            loop
            playsInline
            autoPlay={!reducedMotion}
            className="w-full h-full"
            style={mediaStyle}
          />
        ) : (
          <img
            src={customUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full"
            style={mediaStyle}
          />
        )
      ) : preset.kind === "animated" ? (
        <div
          className={`w-full h-full ${reducedMotion ? "" : "foundry-ambient-animated"}`}
          style={{
            backgroundImage: preset.gradient,
            filter: `blur(${Math.max(0, effectiveBlur * 0.5)}px) brightness(${effectiveBrightness})`,
            opacity: isSoft ? (isDarkMode ? 0.65 : 0.45) : 0.92,
          }}
        />
      ) : (
        <img
          src={preset.url}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full"
          style={mediaStyle}
        />
      )}
      <div className="absolute inset-0 pointer-events-none" style={veilStyle} />
    </div>
  );
};

export default CanvasWallpaperLayer;
