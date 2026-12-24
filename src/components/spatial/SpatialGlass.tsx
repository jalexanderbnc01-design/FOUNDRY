/*
 * Spatial Glass components (Phase 6A). Thin, presentational wrappers over styles/spatial-glass.css.
 * Visual language is FOUNDRY's own. No vendor UI is reproduced and no vendor branding is used.
 * No eye tracking or headset sensors are used: gaze-like presentation is keyboard/pointer focus only.
 * These components hold no window-management, authentication or data logic.
 */
import React, { useEffect, useId, useRef } from "react";

export type SpatialLayer = "content" | "raised" | "floating" | "popover" | "modal" | "critical";
export type SpatialTone = "neutral" | "success" | "warning" | "error" | "info";

// Local prop shape: the project has no @types/react, so DOM attribute types are declared here.
// Any other DOM attribute (data-*, aria-*, role, style, tabIndex ...) passes through the index signature.
export type HTMLProps = {
  [key: string]: any;
  className?: string;
  children?: React.ReactNode;
  onClick?: (e: any) => void;
  onKeyDown?: (e: any) => void;
};

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ");

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/* ---------- SpatialGlassPanel: the base surface for any layer ---------- */
export interface SpatialGlassPanelProps extends HTMLProps {
  children?: React.ReactNode;
  layer?: SpatialLayer;
  as?: "div" | "section" | "aside" | "header" | "nav";
}
export function SpatialGlassPanel({ layer = "raised", as = "div", className, children, ...rest }: SpatialGlassPanelProps) {
  const Tag = as as React.ElementType;
  return (
    <Tag className={cx("sg-surface", `sg-layer-${layer}`, className)} data-sg-layer={layer} {...rest}>
      {children}
    </Tag>
  );
}

/* ---------- SpatialCard: raised content card (use sparingly; reading surfaces stay solid) ---------- */
export function SpatialCard({ className, children, ...rest }: HTMLProps) {
  return (
    <SpatialGlassPanel layer="raised" className={cx("sg-card", className)} {...rest}>
      {children}
    </SpatialGlassPanel>
  );
}

/* ---------- SpatialToolbar: floating control group with an accessible name ---------- */
export interface SpatialToolbarProps extends HTMLProps {
  children?: React.ReactNode;
  "aria-label": string;
}
export function SpatialToolbar({ className, children, ...rest }: SpatialToolbarProps) {
  return (
    <SpatialGlassPanel layer="floating" role="toolbar" className={cx("sg-toolbar", className)} {...rest}>
      {children}
    </SpatialGlassPanel>
  );
}

/* ---------- SpatialDock: stable docked controls (bottom bar on narrow screens) ---------- */
export function SpatialDock({ className, children, ...rest }: HTMLProps & { "aria-label": string }) {
  return (
    <SpatialGlassPanel layer="floating" role="region" className={cx("sg-dock", className)} {...rest}>
      {children}
    </SpatialGlassPanel>
  );
}

/* ---------- SpatialPopover: non-modal transient panel. Escape closes it; no focus trap. ---------- */
export interface SpatialPopoverProps {
  open: boolean;
  onClose: () => void;
  label: string;
  className?: string;
  children: React.ReactNode;
}
export function SpatialPopover({ open, onClose, label, className, children }: SpatialPopoverProps) {
  if (!open) return null;
  return (
    <SpatialGlassPanel
      layer="popover"
      role="dialog"
      aria-label={label}
      className={cx("sg-popover", className)}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
    >
      {children}
    </SpatialGlassPanel>
  );
}

/* ---------- SpatialModal: dialog with scrim, Escape, Tab focus trap and focus restore ---------- */
export interface SpatialModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  className?: string;
  children: React.ReactNode;
}
export function SpatialModal({ open, onClose, title, className, children }: SpatialModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    const first = panelRef.current?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panelRef.current)?.focus();
    return () => { returnFocusRef.current?.focus?.(); };
  }, [open]);

  if (!open) return null;

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key !== "Tab" || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (items.length === 0) { e.preventDefault(); return; }
    const first = items[0], last = items[items.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey && (active === first || !panelRef.current.contains(active))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <div className="sg-scrim" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={panelRef}
        onKeyDown={onKeyDown}
        data-fp-variant="large"
        data-fp-focused="true"
        className={cx("foundry-frame sg-modal flex flex-col overflow-hidden", className)}
        style={{ padding: 0 }}
      >
        <div className="foundry-frame__header px-4 flex items-center justify-between gap-3 shrink-0">
          <h2 id={titleId} className="sg-window-header__title" style={{ margin: 0, fontSize: 13 }}>{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            title="Close"
            className="foundry-frame__control foundry-frame__control--close"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className="foundry-frame__body flex-1 min-h-0 overflow-auto p-5">
          {children}
        </div>
      </div>
    </div>
  );
}

/* ---------- SpatialStatusPill: status or connection indicator (icon + text + tone) ---------- */
export interface SpatialStatusPillProps extends HTMLProps {
  tone?: SpatialTone;
  icon?: React.ReactNode;
  children: React.ReactNode;
  role?: "status" | "note" | "img";
  className?: string;
}
export function SpatialStatusPill({ tone = "neutral", icon, children, role = "status", className, ...rest }: SpatialStatusPillProps) {
  return (
    <span role={role} className={cx("sg-status", tone !== "neutral" && `sg-status--${tone}`, className)} {...rest}>
      {icon ? <span aria-hidden="true">{icon}</span> : null}
      <span>{children}</span>
    </span>
  );
}

/* ---------- SpatialIconButton: icon-only control; aria-label is required ---------- */
export interface SpatialIconButtonProps extends HTMLProps {
  children?: React.ReactNode;
  "aria-label": string;
  pressed?: boolean;
}
export function SpatialIconButton({ pressed, className, children, ...rest }: SpatialIconButtonProps) {
  return (
    <button
      type="button"
      className={cx("sg-icon-button", className)}
      aria-pressed={pressed === undefined ? undefined : pressed}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ---------- SpatialSegmentedControl: radio group with arrow-key selection (roving focus) ---------- */
export interface SpatialSegmentedControlProps<T extends string> {
  "aria-label": string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}
export function SpatialSegmentedControl<T extends string>({ "aria-label": label, options, value, onChange, className }: SpatialSegmentedControlProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const move = (index: number, dir: 1 | -1) => {
    const next = (index + dir + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={cx("sg-segmented", className)}>
      {options.map((opt, i) => {
        const checked = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className="sg-segmented__option"
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); move(i, 1); }
              else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); move(i, -1); }
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- SpatialWindowHeader: header for floating panels. Drag is visual only (no window logic here). ---------- */
export interface SpatialWindowHeaderProps {
  title: string;
  meta?: string;
  active?: boolean;
  draggable?: boolean;
  onClose?: () => void;
  onMinimize?: () => void;
  onExpand?: () => void;
  dragProps?: HTMLProps;
  icon?: React.ReactNode;
  children?: React.ReactNode;
}
export function SpatialWindowHeader({ title, meta, active = true, draggable = false, onClose, onMinimize, onExpand, dragProps, icon, children }: SpatialWindowHeaderProps) {
  return (
    <header className="sg-window-header" data-active={active ? "true" : "false"}>
      <div className="sg-window-header__drag" data-sg-draggable={draggable ? "true" : "false"} data-sg-drag-region="" {...dragProps}>
        {icon ? <span aria-hidden="true">{icon}</span> : null}
        <div style={{ minWidth: 0 }}>
          <div className="sg-window-header__title">{title}</div>
          {meta ? <div className="sg-window-header__meta">{meta}</div> : null}
        </div>
      </div>
      <div className="sg-window-header__actions">
        {children}
        {onMinimize ? <SpatialIconButton aria-label="Minimise window" onClick={onMinimize}>−</SpatialIconButton> : null}
        {onExpand ? <SpatialIconButton aria-label="Expand window" onClick={onExpand}>+</SpatialIconButton> : null}
        {onClose ? <SpatialIconButton aria-label="Close window" onClick={onClose}>×</SpatialIconButton> : null}
      </div>
    </header>
  );
}

/* ---------- SpatialFocusRing: visible keyboard focus for any wrapped control group ---------- */
export function SpatialFocusRing({ gaze = false, className, children, ...rest }: HTMLProps & { gaze?: boolean }) {
  return <div className={cx("sg-focus-ring", className)} data-sg-gaze={gaze ? "focus" : undefined} {...rest}>{children}</div>;
}

/* ---------- SpatialDepthLayer: states the layer of a subtree (stacking order + documented elevation) ---------- */
export function SpatialDepthLayer({ layer, className, children, ...rest }: HTMLProps & { layer: "base" | SpatialLayer }) {
  return <div className={cx(`sg-depth-${layer}`, className)} data-sg-depth={layer} {...rest}>{children}</div>;
}

/* ---------- SpatialButton: unified button primitive across glass surfaces ---------- */
export interface SpatialButtonProps extends HTMLProps {
  variant?: "default" | "primary" | "ghost" | "danger";
  size?: "sm" | "md";
}
export function SpatialButton({ variant = "default", size = "md", className, children, ...rest }: SpatialButtonProps) {
  const variantClass =
    variant === "primary"
      ? "su-btn--primary"
      : variant === "ghost"
      ? "su-btn--ghost"
      : variant === "danger"
      ? "su-btn--danger"
      : "";
  const sizeClass = size === "sm" ? "text-xs px-2.5 min-h-[28px]" : "";
  return (
    <button type="button" className={cx("su-btn", variantClass, sizeClass, className)} {...rest}>
      {children}
    </button>
  );
}

/* ---------- SpatialField: unified input field primitive ---------- */
export function SpatialField({ className, ...rest }: HTMLProps) {
  return <input className={cx("su-field", className)} {...rest} />;
}
