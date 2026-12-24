import React, { useEffect, useRef, useState } from "react";
import { googleOAuthManager, GoogleAccountState } from "../services/google/GoogleOAuthManager";
import { StateMessage } from "./ui/StateMessage";

export type AccountPanelMode = "login" | "signup" | "reset";

export interface AccountLoginPanelProps {
  isOpen: boolean;
  isDrawerOpen: boolean;
  googleState: GoogleAccountState;
  onClose: () => void;
  onContinueAsGuest?: () => void;
  onOpenWorkspaceSettings?: () => void;
}

/**
 * Phase 6: restyled to the Foundry student design system (see styles/student-ui.css).
 * Visual changes only. Authentication calls, modes, focus trap, Escape handling, guest entry and
 * account actions are unchanged; the only added state (statusTone) just colors the status line.
 */
export const AccountLoginPanel: React.FC<AccountLoginPanelProps> = ({
  isOpen,
  isDrawerOpen,
  googleState,
  onClose,
  onContinueAsGuest,
  onOpenWorkspaceSettings,
}) => {
  const [mode, setMode] = useState<AccountPanelMode>("login");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  // Presentation only: how the status line is styled. Auth outcomes are decided by googleOAuthManager.
  const [statusTone, setStatusTone] = useState<"loading" | "success" | "error">("loading");
  const [imgError, setImgError] = useState(false);
  // Local student sign-in (student ID + password, /sign-in backend). Shown only when the user switches to it.
  const [localMode, setLocalMode] = useState(false);
  const [studentId, setStudentId] = useState("");

  const panelRef = useRef<HTMLElement>(null);
  const googleBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setImgError(false);
  }, [googleState.photoUrl]);

  useEffect(() => {
    if (!isOpen) return;
    setStatusMessage("");
    setPassword("");
    setShowPassword(false);

    const focusTimer = window.setTimeout(() => {
      if (!googleState.accountAuthenticated && mode !== "reset") {
        googleBtnRef.current?.focus();
      } else {
        closeBtnRef.current?.focus();
      }
    }, 30);
    return () => window.clearTimeout(focusTimer);
  }, [isOpen, googleState.accountAuthenticated]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setPassword("");
        onClose();
        return;
      }
      if (e.key === "Tab" && panelRef.current) {
        const nodes = Array.from(
          panelRef.current.querySelectorAll("button, input, a[href]")
        ) as HTMLElement[];
        const focusable = nodes.filter(
          (node) => !node.hasAttribute("disabled") && node.getClientRects().length > 0
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const switchMode = (nextMode: AccountPanelMode) => {
    setMode(nextMode);
    setPassword("");
    setShowPassword(false);
    setStatusMessage("");
  };

  const handleGoogleSignIn = async () => {
    if (busy) return;
    setBusy(true);
    setStatusTone("loading");
    setStatusMessage("Connecting...");
    try {
      const result = await googleOAuthManager.signInBasicWithGoogle();
      setStatusTone(result.ok ? "success" : "error");
      setStatusMessage(result.message);
      if (result.authenticated) {
        setPassword("");
        onClose();
      }
    } catch {
      setStatusTone("error");
      setStatusMessage("Unable to complete Google sign-in. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatusTone("loading");
    setStatusMessage("Connecting...");
    try {
      if (mode === "signup") {
        const res = await googleOAuthManager.createAccountWithEmail({
          firstName,
          lastName,
          email,
          password,
        });
        setStatusTone(res.ok ? "success" : "error");
        setStatusMessage(res.message);
        setPassword("");
        if (res.authenticated) {
          onClose();
        }
      } else if (mode === "reset") {
        const res = await googleOAuthManager.sendPasswordRecovery(email);
        setStatusTone(res.ok ? "success" : "error");
        setStatusMessage(res.message);
      } else {
        const res = await googleOAuthManager.signInWithEmail(email, password);
        setStatusTone(res.ok ? "success" : "error");
        setStatusMessage(res.message);
        setPassword("");
        if (res.authenticated) {
          onClose();
        }
      }
    } catch {
      setStatusTone("error");
      setStatusMessage("Unable to complete the request. Check your connection or account and try again.");
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  const switchToLocal = () => {
    setLocalMode(true);
    setPassword("");
    setShowPassword(false);
    setStatusMessage("");
  };

  const switchToFirebase = () => {
    setLocalMode(false);
    setPassword("");
    setShowPassword(false);
    setStatusMessage("");
  };

  const handleLocalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatusTone("loading");
    setStatusMessage("Connecting...");
    try {
      const response = await fetch("/api/auth/student/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId, password }),
      });
      setPassword("");
      if (response.ok) {
        // The session cookie is set; reload so the workspace loads with it.
        window.location.reload();
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { code?: string };
      setStatusTone("error");
      setStatusMessage(
        body.code === "LOCKED_OUT"
          ? "Too many attempts. Try again later."
          : "Sign-in failed. Check your student ID and password."
      );
    } catch {
      setPassword("");
      setStatusTone("error");
      setStatusMessage("Unable to reach the sign-in service. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (busy) return;
    setBusy(true);
    setStatusTone("loading");
    setStatusMessage("Signing out...");
    try {
      await googleOAuthManager.signOut();
      setMode("login");
      setEmail("");
      setFirstName("");
      setLastName("");
      setPassword("");
      setStatusTone("success");
      setStatusMessage("Signed out.");
    } finally {
      setBusy(false);
    }
  };

  const isAuthenticated = googleState.accountAuthenticated;
  const displayName =
    googleState.displayName ||
    (googleState.email ? googleState.email.split("@")[0] : "") ||
    "Foundry Account";
  const initialLetter = displayName.charAt(0).toUpperCase() || "F";
  const workspaceAuthorized = googleState.connected && googleState.verified;
  const providerLabel =
    googleState.authProvider === "google.com"
      ? "Google Account"
      : googleState.authProvider === "password"
      ? "Email & Password"
      : "Authenticated Session";

  const isSignup = mode === "signup";
  const isReset = mode === "reset";
  const heroTitle = isAuthenticated
    ? "Your account"
    : isSignup
    ? "Create your account"
    : isReset
    ? "Reset your password"
    : "Welcome back";
  const heroSubtitle = isAuthenticated
    ? googleState.email || "Active Foundry workspace session."
    : isSignup
    ? "Set up your Foundry student workspace."
    : isReset
    ? "Enter your account email to reset your password."
    : "Sign in to continue your coursework.";

  const linkClass =
    "border-0 p-0 bg-transparent text-[var(--su-text-link)] underline underline-offset-[3px] text-[13px] cursor-pointer rounded-sm";

  const statusBlock = statusMessage ? (
    <div className="mt-3">
      <StateMessage kind={statusTone} title={statusMessage} />
    </div>
  ) : null;

  return (
    <div
      data-foundry-account-panel="true"
      className={`fixed inset-y-0 right-0 z-[205] flex items-center justify-center p-3 sm:p-6 overflow-y-auto pointer-events-none ${
        isDrawerOpen
          ? "left-0 sm:left-80"
          : "left-0 bg-[var(--su-bg-overlay)] pointer-events-auto"
      }`}
    >
      <div className="w-full max-w-[400px] my-auto pointer-events-auto">
        <section
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="foundry-account-heading"
          className="sg-surface sg-layer-modal w-full rounded-2xl text-[14px] leading-[1.5] p-5 sm:p-7 animate-in fade-in slide-in-from-bottom-2 duration-200"
          style={{ fontFamily: "var(--su-font-sans)" }}
        >
          {/* Brand row + close */}
          <div className="flex items-center justify-between mb-5">
            <div className="inline-flex items-center gap-2 text-[11px] font-extrabold tracking-[0.18em] text-[var(--su-text-secondary)]">
              <svg viewBox="0 0 32 32" className="w-[22px] h-[22px]" aria-hidden="true">
                <path fill="#8ad0ec" d="M16 2 29 10 16 18 3 10Z" />
                <path fill="#e8b068" d="m3 13 13 8 13-8v6l-13 8-13-8Z" />
                <path fill="#7eb2d7" d="m3 21 13 8 13-8v3l-13 8-13-8Z" />
              </svg>
              <span>FOUNDRY</span>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={() => {
                setPassword("");
                onClose();
              }}
              aria-label="Close login panel"
              className="su-icon-btn !w-9 !h-9 !border-[var(--su-border)] !text-[var(--su-text-primary)]"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-4 h-4" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          <h1 id="foundry-account-heading" className="text-[22px] leading-[1.2] font-semibold tracking-[-0.01em] m-0">
            {heroTitle}
          </h1>
          <p className="text-[14px] m-0 mt-1 mb-5 text-[var(--su-text-secondary)] [overflow-wrap:anywhere]">{heroSubtitle}</p>

          {isAuthenticated ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3.5 p-3.5 rounded-xl border border-[var(--su-border)] bg-[var(--su-bg-panel)]">
                {googleState.photoUrl && !imgError ? (
                  <img
                    src={googleState.photoUrl}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-12 h-12 rounded-full object-cover shrink-0 border border-[var(--su-border)]"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="w-12 h-12 rounded-full bg-[var(--su-accent)] text-[var(--su-text-on-accent)] font-bold text-lg flex items-center justify-center shrink-0"
                  >
                    {initialLetter}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[15px] truncate">{displayName}</div>
                  <div className="text-[13px] text-[var(--su-text-secondary)] truncate">
                    {googleState.email || "No email on profile"}
                  </div>
                  <div className="text-[12px] text-[var(--su-text-muted)] mt-0.5">{providerLabel}</div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-[var(--su-border)] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold">Google Workspace APIs</span>
                  <span className={`su-badge ${workspaceAuthorized ? "su-badge--success" : ""}`}>
                    {workspaceAuthorized ? `${googleState.scopes.length} scopes active` : "Not authorized"}
                  </span>
                </div>
                <p className="text-[13px] text-[var(--su-text-secondary)] m-0">
                  {workspaceAuthorized
                    ? "Drive, Calendar, Classroom, Docs, Sheets, and Tasks permissions are verified for this session."
                    : "Your Foundry account is signed in. Google Workspace permissions are requested only when needed."}
                </p>
                {onOpenWorkspaceSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenWorkspaceSettings();
                    }}
                    className={linkClass}
                  >
                    {workspaceAuthorized
                      ? "Manage Workspace permissions in Settings"
                      : "Configure Workspace permissions in Settings"}
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                <button type="button" onClick={onClose} className="su-btn su-btn--primary su-btn--block su-btn--touch">
                  Return to workspace
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSignOut}
                  className="su-btn su-btn--block su-btn--touch"
                >
                  {busy ? "Signing out..." : "Sign out"}
                </button>
              </div>

              {statusBlock}
            </div>
          ) : localMode ? (
            <>
              <form onSubmit={handleLocalSubmit}>
                <div className="grid gap-3">
                  <div>
                    <label htmlFor="foundry-local-student" className="su-label">Student ID</label>
                    <input
                      id="foundry-local-student"
                      type="text"
                      autoComplete="username"
                      required
                      maxLength={64}
                      value={studentId}
                      onChange={(e) => setStudentId(e.target.value)}
                      className="su-field min-w-0"
                    />
                  </div>
                  <div>
                    <label htmlFor="foundry-local-password" className="su-label">Password</label>
                    <div className="relative">
                      <input
                        id="foundry-local-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        maxLength={256}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="su-field min-w-0 !pr-12"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        aria-pressed={showPassword}
                        className="su-icon-btn absolute right-1 top-1/2 -translate-y-1/2 !w-10 !h-10"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          className="w-[18px] h-[18px]"
                          aria-hidden="true"
                        >
                          <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
                          <circle cx="12" cy="12" r="3" />
                          {showPassword && <path d="M3 3l18 18" />}
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
                <div className="h-4" />
                <button
                  type="submit"
                  disabled={busy}
                  aria-busy={busy || undefined}
                  className="su-btn su-btn--primary su-btn--block su-btn--touch"
                >
                  {busy ? "Working..." : "Sign in"}
                </button>
              </form>

              {statusBlock}

              <div className="mt-5">
                <button type="button" onClick={switchToFirebase} className="su-btn su-btn--block su-btn--touch">
                  Back to Google or email sign-in
                </button>
              </div>
            </>
          ) : (
            <>
              {!isReset && (
                <>
                  <button
                    ref={googleBtnRef}
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleSignIn}
                    className="su-btn su-btn--block su-btn--touch"
                  >
                    <svg viewBox="0 0 48 48" className="w-[20px] h-[20px]" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.2h6.7c3.9-3.6 6-8.8 6-15.1z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 44c5.5 0 10.2-1.8 13.6-4.9l-6.7-5.2a12.3 12.3 0 0 1-18.3-6.4H5.7v5.4A20 20 0 0 0 24 44z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M12.6 27.5a12 12 0 0 1 0-7V15H5.7a20 20 0 0 0 0 17.9z"
                      />
                      <path
                        fill="#EA4335"
                        d="M24 12c3 0 5.6 1 7.7 3l5.8-5.8A19.3 19.3 0 0 0 24 4 20 20 0 0 0 5.7 15l6.9 5.5A12 12 0 0 1 24 12z"
                      />
                    </svg>
                    <span>Sign in with Google</span>
                  </button>

                  <div className="flex items-center gap-3 text-[12px] text-[var(--su-text-muted)] my-4" aria-hidden="true">
                    <span className="h-px bg-[var(--su-border)] flex-1" />
                    <span>or use email</span>
                    <span className="h-px bg-[var(--su-border)] flex-1" />
                  </div>
                </>
              )}

              <form onSubmit={handleFormSubmit}>
                <div className="grid gap-3">
                  {isSignup && (
                    <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="foundry-account-first" className="su-label">First name</label>
                        <input
                          id="foundry-account-first"
                          type="text"
                          autoComplete="given-name"
                          required
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          className="su-field min-w-0"
                        />
                      </div>
                      <div>
                        <label htmlFor="foundry-account-last" className="su-label">Last name</label>
                        <input
                          id="foundry-account-last"
                          type="text"
                          autoComplete="family-name"
                          required
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          className="su-field min-w-0"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label htmlFor="foundry-account-email" className="su-label">Email address</label>
                    <input
                      id="foundry-account-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="su-field min-w-0"
                    />
                  </div>

                  {!isReset && (
                    <div>
                      <label htmlFor="foundry-account-password" className="su-label">Password</label>
                      <div className="relative">
                        <input
                          id="foundry-account-password"
                          type={showPassword ? "text" : "password"}
                          autoComplete={isSignup ? "new-password" : "current-password"}
                          required
                          minLength={isSignup ? 8 : undefined}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="su-field min-w-0 !pr-12"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          aria-pressed={showPassword}
                          className="su-icon-btn absolute right-1 top-1/2 -translate-y-1/2 !w-10 !h-10"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            className="w-[18px] h-[18px]"
                            aria-hidden="true"
                          >
                            <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
                            <circle cx="12" cy="12" r="3" />
                            {showPassword && <path d="M3 3l18 18" />}
                          </svg>
                        </button>
                      </div>
                      {isSignup && <p className="su-meta m-0 mt-1">At least 8 characters.</p>}
                    </div>
                  )}
                </div>

                {mode === "login" && (
                  <div className="flex justify-end mt-2 mb-4">
                    <button type="button" onClick={() => switchMode("reset")} className={linkClass}>
                      Forgot password?
                    </button>
                  </div>
                )}
                {mode !== "login" && <div className="h-4" />}

                <button
                  type="submit"
                  disabled={busy}
                  aria-busy={busy || undefined}
                  className="su-btn su-btn--primary su-btn--block su-btn--touch"
                >
                  {busy
                    ? "Working..."
                    : isSignup
                    ? "Create account"
                    : isReset
                    ? "Send reset link"
                    : "Sign in"}
                </button>
              </form>

              {statusBlock}

              {mode === "login" ? (
                <div className="mt-5">
                  <button type="button" onClick={switchToLocal} className="su-btn su-btn--block su-btn--touch">
                    Switch to local login
                  </button>
                </div>
              ) : (
                <p className="text-center text-[13px] text-[var(--su-text-secondary)] mt-5 mb-0">
                  <span>{isReset ? "Remembered it?" : "Already have an account?"}</span>{" "}
                  <button type="button" onClick={() => switchMode("login")} className={linkClass}>
                    Sign in
                  </button>
                </p>
              )}

              {onContinueAsGuest && !isReset && (
                <div className="mt-5 pt-4 border-t border-[var(--su-border)]">
                  <button
                    type="button"
                    onClick={onContinueAsGuest}
                    className="su-btn su-btn--ghost su-btn--block su-btn--touch !border-[var(--su-border)]"
                  >
                    Continue as guest
                  </button>
                  <p className="su-meta text-center m-0 mt-2">
                    No account needed. You can sign in later from the menu.
                  </p>
                </div>
              )}

              <p className="su-meta text-center m-0 mt-4">
                Google permissions are requested only when needed.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
