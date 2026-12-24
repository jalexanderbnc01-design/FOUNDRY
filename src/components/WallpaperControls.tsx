import React, { useRef, useState } from "react";
import { Image as ImageIcon, Upload, Trash2, Sparkles, Grid, Eye, Sliders, X, Film } from "lucide-react";
import {
  WALLPAPER_PRESETS,
  saveCustomWallpaperFile,
  deleteCustomWallpaperFile,
} from "../data/wallpapers";
import { settingsManager, FoundrySettings } from "../services/SettingsManager";
import { useFoundrySettings } from "./settings/settingsUi";
import { SpatialGlassPanel, SpatialSegmentedControl } from "./spatial/SpatialGlass";
import { FOUNDRY_Z_LAYERS } from "../theme";

export const WallpaperControls: React.FC<{
  compact?: boolean;
  onSyncGridToggle?: (visible: boolean) => void;
}> = ({ compact = false, onSyncGridToggle }) => {
  const { settings, update } = useFoundrySettings();
  const wp = settings.wallpaper;
  const app = settings.appearance;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadError(null);

    const isVideo = file.type.startsWith("video/");
    const isImage = file.type.startsWith("image/");
    if (!isImage && !isVideo) {
      setUploadError("Please select an image (PNG, JPG, WebP) or video (MP4, WebM) file.");
      return;
    }

    const mediaId = `custom-${Date.now()}`;
    try {
      if (wp.customMediaId) {
        await deleteCustomWallpaperFile(wp.customMediaId);
      }
      await saveCustomWallpaperFile(mediaId, file);
      update("wallpaper", {
        sourceId: "custom",
        customMediaId: mediaId,
        customMediaName: file.name,
        customMediaType: isVideo ? "video" : "image",
        mode: wp.mode === "clean" ? "soft" : wp.mode,
      });
    } catch {
      setUploadError("Could not store wallpaper media in browser storage.");
    }
  };

  const handleRemoveCustom = async () => {
    if (wp.customMediaId) {
      await deleteCustomWallpaperFile(wp.customMediaId);
    }
    update("wallpaper", {
      sourceId: WALLPAPER_PRESETS[0].id,
      customMediaId: null,
      customMediaName: null,
      customMediaType: null,
    });
  };

  return (
    <div className="space-y-5">
      {/* Mode selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-[var(--su-text-primary)]">Canvas Atmosphere Mode</div>
          <div className="text-[11px] text-[var(--su-text-muted)]">
            Clean keeps a calm solid paper; Soft diffuses wallpaper for long study sessions.
          </div>
        </div>
        <SpatialSegmentedControl<"clean" | "soft" | "visible">
          aria-label="Wallpaper display mode"
          value={wp.mode}
          onChange={(mode) => update("wallpaper", { mode })}
          options={[
            { value: "clean", label: "Clean Canvas" },
            { value: "soft", label: "Soft" },
            { value: "visible", label: "Visible" },
          ]}
        />
      </div>

      {/* Wallpaper Gallery + Custom Upload */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--su-text-secondary)]">
            Wallpaper Presets & Custom Media
          </span>
          <div className="flex items-center gap-2">
            {wp.customMediaId && (
              <button
                type="button"
                onClick={handleRemoveCustom}
                className="su-btn text-[11px] min-h-[28px] px-2.5"
                title="Remove uploaded wallpaper"
              >
                <Trash2 size={12} />
                <span>Clear Upload</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="su-btn su-btn--primary text-[11px] min-h-[28px] px-3"
            >
              <Upload size={12} />
              <span>Upload Image / Video</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/mp4,video/webm"
              className="hidden"
              onChange={handleUpload}
            />
          </div>
        </div>

        {uploadError && (
          <div className="text-[11px] text-[var(--su-error)]">{uploadError}</div>
        )}

        {wp.customMediaId && (
          <button
            type="button"
            onClick={() =>
              update("wallpaper", {
                sourceId: "custom",
                mode: wp.mode === "clean" ? "soft" : wp.mode,
              })
            }
            className={`w-full flex items-center justify-between px-3 py-2 rounded-[10px] border text-left transition-colors ${
              wp.sourceId === "custom"
                ? "border-[var(--su-accent)] bg-[var(--su-accent-soft)] text-[var(--su-text-primary)]"
                : "border-[var(--su-border)] bg-[var(--su-glass-bg-control)] text-[var(--su-text-secondary)]"
            }`}
          >
            <span className="flex items-center gap-2 text-xs truncate">
              {wp.customMediaType === "video" ? <Film size={14} /> : <ImageIcon size={14} />}
              <span className="truncate">Custom: {wp.customMediaName || "Uploaded media"}</span>
            </span>
            <span className="text-[11px] opacity-80">{wp.sourceId === "custom" ? "Active" : "Select"}</span>
          </button>
        )}

        <div
          className={`grid gap-2 ${
            compact ? "grid-cols-4 max-h-[200px]" : "grid-cols-4 sm:grid-cols-6 max-h-[240px]"
          } overflow-y-auto foundry-scroll-area pr-1`}
        >
          {WALLPAPER_PRESETS.map((preset) => {
            const selected = wp.sourceId === preset.id && wp.mode !== "clean";
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.label}
                aria-label={preset.label}
                onClick={() =>
                  update("wallpaper", {
                    sourceId: preset.id,
                    mode: wp.mode === "clean" ? "soft" : wp.mode,
                  })
                }
                className={`group relative aspect-[16/10] rounded-[8px] overflow-hidden border transition-all cursor-pointer ${
                  selected
                    ? "border-[var(--su-accent)] ring-2 ring-[var(--su-accent)]/40"
                    : "border-[var(--su-border)] hover:border-[var(--su-border-strong)] opacity-85 hover:opacity-100"
                }`}
              >
                {preset.kind === "animated" ? (
                  <div
                    className="w-full h-full flex items-end p-1.5"
                    style={{ backgroundImage: preset.gradient }}
                  >
                    <span className="inline-flex items-center gap-1 text-[9px] font-medium text-white/90 truncate">
                      <Sparkles size={10} />
                      <span>Animated</span>
                    </span>
                  </div>
                ) : (
                  <img
                    src={preset.thumbUrl || preset.url}
                    alt={preset.label}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Wallpaper Sliders & Positioning */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
        <div>
          <label className="block text-[11px] font-medium text-[var(--su-text-secondary)] mb-1.5 tabular-nums">
            Brightness ({Math.round(wp.brightness * 100)}%)
          </label>
          <input
            type="range"
            min="0.3"
            max="1.35"
            step="0.05"
            value={wp.brightness}
            onChange={(e) => update("wallpaper", { brightness: parseFloat(e.target.value) })}
            className="w-full accent-[var(--su-accent)]"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[var(--su-text-secondary)] mb-1.5 tabular-nums">
            Wallpaper Blur ({wp.blur}px)
          </label>
          <input
            type="range"
            min="0"
            max="32"
            step="2"
            value={wp.blur}
            onChange={(e) => update("wallpaper", { blur: parseInt(e.target.value, 10) })}
            className="w-full accent-[var(--su-accent)]"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[var(--su-text-secondary)] mb-1.5">
            Positioning
          </label>
          <select
            value={wp.position}
            onChange={(e) =>
              update("wallpaper", {
                position: e.target.value as FoundrySettings["wallpaper"]["position"],
              })
            }
            className="foundry-glass-input w-full px-2.5 py-1.5 text-xs"
          >
            <option value="cover">Fill Screen (Cover)</option>
            <option value="contain">Fit Entire Image</option>
            <option value="center">Center Original</option>
          </select>
        </div>
      </div>

      {/* Grid Visibility & Opacity + Accessibility */}
      <div className="divide-y divide-[var(--su-border)] border-t border-b border-[var(--su-border)]">
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex items-center gap-2">
            <Grid size={14} className="text-[var(--su-text-secondary)]" />
            <div>
              <div className="text-xs font-medium text-[var(--su-text-primary)]">Canvas Dot Grid</div>
              <div className="text-[11px] text-[var(--su-text-muted)] tabular-nums">
                Opacity {Math.round(wp.gridOpacity * 100)}%
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="range"
              aria-label="Grid opacity"
              min="0.1"
              max="1.0"
              step="0.05"
              value={wp.gridOpacity}
              disabled={!wp.gridVisible}
              onChange={(e) => update("wallpaper", { gridOpacity: parseFloat(e.target.value) })}
              className="w-28 accent-[var(--su-accent)] disabled:opacity-40"
            />
            <input
              type="checkbox"
              aria-label="Toggle dot grid"
              checked={wp.gridVisible}
              onChange={(e) => {
                update("wallpaper", { gridVisible: e.target.checked });
                onSyncGridToggle?.(e.target.checked);
              }}
              className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
            />
          </div>
        </div>

        <label className="flex items-center justify-between py-3 cursor-pointer">
          <div className="flex items-center gap-2">
            <Eye size={14} className="text-[var(--su-text-secondary)]" />
            <div>
              <div className="text-xs font-medium text-[var(--su-text-primary)]">Reduced Transparency</div>
              <div className="text-[11px] text-[var(--su-text-muted)]">
                Replace frosted glass surfaces with calm solid backgrounds
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={app.reducedTransparency}
            onChange={(e) => update("appearance", { reducedTransparency: e.target.checked })}
            className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between py-3 cursor-pointer">
          <div className="flex items-center gap-2">
            <Sliders size={14} className="text-[var(--su-text-secondary)]" />
            <div>
              <div className="text-xs font-medium text-[var(--su-text-primary)]">Reduced Motion</div>
              <div className="text-[11px] text-[var(--su-text-muted)]">
                Pause animated wallpapers and minimize UI transitions
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={app.reducedMotion}
            onChange={(e) => update("appearance", { reducedMotion: e.target.checked })}
            className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
};

export const WallpaperPickerModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onSyncGridToggle?: (visible: boolean) => void;
}> = ({ open, onClose, onSyncGridToggle }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 sg-scrim flex items-center justify-center p-4"
      style={{ zIndex: FOUNDRY_Z_LAYERS.dialog }}
      onClick={onClose}
    >
      <SpatialGlassPanel
        layer="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Canvas Wallpaper and Atmosphere"
        className="w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col rounded-[18px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sg-window-header px-5 py-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <ImageIcon size={16} className="text-[var(--su-accent)] shrink-0" />
            <div>
              <div className="text-sm font-semibold text-[var(--su-text-primary)]">
                Wallpaper & Canvas Atmosphere
              </div>
              <div className="text-[11px] text-[var(--su-text-muted)]">
                Customize backdrop mode, grid opacity, and glass accessibility
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallpaper picker"
            className="sg-icon-button"
          >
            <X size={16} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto foundry-scroll-area">
          <WallpaperControls onSyncGridToggle={onSyncGridToggle} />
        </div>
      </SpatialGlassPanel>
    </div>
  );
};
