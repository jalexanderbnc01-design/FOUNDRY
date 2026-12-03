import React, { useEffect, useRef, useState } from "react";
import { googleOAuthManager, GoogleAccountState } from "../services/google/GoogleOAuthManager";

export type AccountPanelMode = "login" | "signup" | "reset";

export interface AccountLoginPanelProps {
  isOpen: boolean;
  isDrawerOpen: boolean;
  googleState: GoogleAccountState;
  onClose: () => void;
  onContinueAsGuest?: () => void;
  onOpenWorkspaceSettings?: () => void;
}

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
  const [imgError, setImgError] = useState(false);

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
    setStatusMessage("Connecting...");
    try {
      const result = await googleOAuthManager.signInBasicWithGoogle();
      setStatusMessage(result.message);
      if (result.authenticated) {
        setPassword("");
        onClose();
      }
    } catch {
      setStatusMessage("Unable to complete Google sign-in. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatusMessage("Connecting...");
    try {
      if (mode === "signup") {
        const res = await googleOAuthManager.createAccountWithEmail({
          firstName,
          lastName,
          email,
          password,
        });
        setStatusMessage(res.message);
        setPassword("");
        if (res.authenticated) {
          onClose();
        }
      } else if (mode === "reset") {
        const res = await googleOAuthManager.sendPasswordRecovery(email);
        setStatusMessage(res.message);
      } else {
        const res = await googleOAuthManager.signInWithEmail(email, password);
        setStatusMessage(res.message);
        setPassword("");
        if (res.authenticated) {
          onClose();
        }
      }
    } catch {
      setStatusMessage("Unable to complete the request. Check your connection or account and try again.");
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMessage("Signing out...");
    try {
      await googleOAuthManager.signOut();
      setMode("login");
      setEmail("");
      setFirstName("");
      setLastName("");
      setPassword("");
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
    ? "Your account."
    : isSignup
    ? "Create an account"
    : isReset
    ? "Reset password"
    : "Welcome back.";
  const heroSubtitle = isAuthenticated
    ? googleState.email || "Active Foundry workspace session."
    : isSignup
    ? "Start your learning journey."
    : isReset
    ? "Recover your Foundry account."
    : "Your education and research workspace.";

  return (
    <div
      data-foundry-account-panel="true"
      className={`fixed inset-y-0 right-0 z-[205] flex items-center justify-center p-4 sm:p-8 overflow-y-auto pointer-events-none ${
        isDrawerOpen
          ? "left-0 sm:left-80"
          : "left-0 bg-[#080b10a0] backdrop-blur-[5px] pointer-events-auto"
      }`}
    >
      <div className="w-full max-w-[420px] my-auto pointer-events-auto">
        <section
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="foundry-account-heading"
          className="w-full rounded-[32px] overflow-hidden bg-white shadow-[0_30px_100px_rgba(0,0,0,0.6)] relative text-[#202328] text-[15px] leading-[1.5] animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => {
              setPassword("");
              onClose();
            }}
            aria-label="Close login panel"
            className="absolute top-3 right-[13px] z-[3] border-0 rounded-full bg-white/20 hover:bg-white/30 text-white w-8 h-8 text-[22px] leading-none flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-3 focus-visible:outline-[#70b9e8] focus-visible:outline-offset-3"
          >
            ×
          </button>

          {/* Hero Banner */}
          <div className="h-[190px] bg-[#de8a68] relative overflow-hidden text-center px-6 pt-[25px] pb-[48px] text-white isolate">
            <div
              aria-hidden="true"
              className="absolute w-[200px] h-[200px] rounded-full bg-[#d7bc73] left-[-135px] top-[64px] -z-10"
            />
            <div
              aria-hidden="true"
              className="absolute w-[220px] h-[220px] rounded-full bg-[#7db99d] right-[-126px] top-[116px] -z-10"
            />
            <div className="inline-flex items-center gap-2 text-[11px] font-extrabold tracking-[2px]">
              <svg viewBox="0 0 32 32" className="w-[23px] h-[23px]" aria-hidden="true">
                <path fill="#8ad0ec" d="M16 2 29 10 16 18 3 10Z" />
                <path fill="#e8b068" d="m3 13 13 8 13-8v6l-13 8-13-8Z" />
                <path fill="#7eb2d7" d="m3 21 13 8 13-8v3l-13 8-13-8Z" />
              </svg>
              <span>FOUNDRY</span>
            </div>
            <h1
              id="foundry-account-heading"
              className="text-[32px] leading-[1.12] tracking-[-1px] mt-[13px] mb-[5px] font-bold"
            >
              {heroTitle}
            </h1>
            <p className="text-[12px] m-0 text-white truncate">{heroSubtitle}</p>
          </div>

          {/* White Form Body */}
          <div className="bg-white relative rounded-t-[30px] -mt-[30px] px-[27px] pt-[29px] pb-[24px]">
            {isAuthenticated ? (
              <div className="space-y-4">
                {/* Profile Card */}
                <div className="flex items-center gap-3.5 p-3.5 rounded-[20px] bg-[#f1f2f3]">
                  {googleState.photoUrl && !imgError ? (
                    <img
                      src={googleState.photoUrl}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      onError={() => setImgError(true)}
                      className="w-12 h-12 rounded-full object-cover shrink-0 border border-[#d8dce0]"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-[#121417] text-white font-bold text-lg flex items-center justify-center shrink-0">
                      {initialLetter}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[15px] text-[#202328] truncate">
                      {displayName}
                    </div>
                    <div className="text-[12px] text-[#656970] truncate">
                      {googleState.email || "No email on profile"}
                    </div>
                    <div className="text-[11px] font-semibold text-[#42566a] mt-0.5">
                      {providerLabel}
                    </div>
                  </div>
                </div>

                {/* Separate Google Workspace Permissions Status */}
                <div className="p-3.5 rounded-[18px] border border-[#e8e9eb] bg-[#f9fafb] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-bold text-[#272d36]">
                      Google Workspace APIs
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        workspaceAuthorized
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {workspaceAuthorized ? `${googleState.scopes.length} scopes active` : "Not authorized"}
                    </span>
                  </div>
                  <p className="text-[12px] text-[#656970] m-0">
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
                      className="text-[12px] font-semibold text-[#272d36] underline underline-offset-3 cursor-pointer bg-transparent border-0 p-0 focus-visible:outline-3 focus-visible:outline-[#70b9e8] focus-visible:outline-offset-3"
                    >
                      {workspaceAuthorized
                        ? "Manage Workspace permissions in Settings"
                        : "Configure Workspace permissions in Settings"}
                    </button>
                  )}
                </div>

                <div className="flex flex-col gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSignOut}
                    className="w-full border-0 bg-[#121417] hover:bg-[#30343b] text-white rounded-[28px] p-[14px] font-bold cursor-pointer disabled:opacity-60 transition-colors focus-visible:outline-3 focus-visible:outline-[#70b9e8] focus-visible:outline-offset-3"
                  >
                    {busy ? "Signing out..." : "Sign out"}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full border border-[#d8dce0] bg-white hover:bg-[#f5f8fc] text-[#202124] rounded-[28px] py-2.5 px-4 text-[13px] font-semibold cursor-pointer transition-colors focus-visible:outline-3 focus-visible:outline-[#70b9e8] focus-visible:outline-offset-3"
                  >
                    Return to workspace
                  </button>
                </div>

                {statusMessage && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="text-[12px] bg-[#f0f5f9] text-[#42566a] px-3 py-2.5 rounded-[10px]"
                  >
                    {statusMessage}
                  </div>
                )}
              </div>
            ) : (
              <>
                {!isReset && (
                  <>
                    <button
                      ref={googleBtnRef}
                      type="button"
                      disabled={busy}
                      onClick={handleGoogleSignIn}
                      className="h-[49px] w-full border border-[#d8dce0] bg-white hover:bg-[#f5f8fc] rounded-[30px] flex items-center justify-center gap-3 font-semibold text-[#202124] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed transition-colors focus-visible:outline-3 focus-visible:outline-[#70b9e8] focus-visible:outline-offset-3"
                    >
                      <svg viewBox="0 0 48 48" className="w-[21px] h-[21px]" aria-hidden="true">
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

                    <div className="flex items-center gap-[13px] text-[12px] text-[#73777c] my-[19px]">
                      <span className="h-px bg-[#e8e9eb] flex-1" />
                      <span>or continue with email</span>
                      <span className="h-px bg-[#e8e9eb] flex-1" />
                    </div>
                  </>
                )}

                <form onSubmit={handleFormSubmit}>
                  <div className="grid gap-[10px]">
                    {isSignup && (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block relative">
                          <span className="sr-only">First name</span>
                          <input
                            type="text"
                            placeholder="First name"
                            autoComplete="given-name"
                            required
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            className="w-full border border-transparent bg-[#f1f2f3] focus:bg-white focus:border-[#9eb9d0] focus:outline-none px-[17px] py-[13px] rounded-[26px] text-[#202328] placeholder:text-[#777c83] min-w-0"
                          />
                        </label>
                        <label className="block relative">
                          <span className="sr-only">Last name</span>
                          <input
                            type="text"
                            placeholder="Last name"
                            autoComplete="family-name"
                            required
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                            className="w-full border border-transparent bg-[#f1f2f3] focus:bg-white focus:border-[#9eb9d0] focus:outline-none px-[17px] py-[13px] rounded-[26px] text-[#202328] placeholder:text-[#777c83] min-w-0"
                          />
                        </label>
                      </div>
                    )}

                    <label className="block relative">
                      <span className="sr-only">Email address</span>
                      <input
                        type="email"
                        placeholder="Email address"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full border border-transparent bg-[#f1f2f3] focus:bg-white focus:border-[#9eb9d0] focus:outline-none px-[17px] py-[13px] rounded-[26px] text-[#202328] placeholder:text-[#777c83] min-w-0"
                      />
                    </label>

                    {!isReset && (
                      <label className="block relative">
                        <span className="sr-only">Password</span>
                        <input
                          type={showPassword ? "text" : "password"}
                          placeholder="Password"
                          autoComplete={isSignup ? "new-password" : "current-password"}
                          required
                          minLength={isSignup ? 8 : undefined}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full border border-transparent bg-[#f1f2f3] focus:bg-white focus:border-[#9eb9d0] focus:outline-none pl-[17px] pr-[52px] py-[13px] rounded-[26px] text-[#202328] placeholder:text-[#777c83] min-w-0"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          aria-pressed={showPassword}
                          className="absolute right-[7px] top-[6px] w-[40px] h-[36px] grid place-items-center border-0 bg-transparent text-[#6c7076] cursor-pointer focus-visible:outline-3 focus-visible:outline-[#70b9e8] focus-visible:outline-offset-3"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            className="w-[19px] h-[19px]"
                            aria-hidden="true"
                          >
                            <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        </button>
                      </label>
                    )}
                  </div>

                  {mode === "login" && (
                    <div className="flex items-center justify-between text-[12px] mt-[10px] mb-[15px] mx-[2px] text-[#656970]">
                      <span>Secure account access</span>
                      <button
                        type="button"
                        onClick={() => switchMode("reset")}
                        className="border-0 p-0 bg-transparent text-[#272d36] underline underline-offset-3 text-[12px] cursor-pointer focus-visible:outline-3 focus-visible:outline-[#70b9e8] focus-visible:outline-offset-3"
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}

                  {mode !== "login" && <div className="h-[15px]" />}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full border-0 bg-[#121417] hover:bg-[#30343b] text-white rounded-[28px] p-[14px] font-bold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed transition-colors focus-visible:outline-3 focus-visible:outline-[#70b9e8] focus-visible:outline-offset-3"
                  >
                    {isSignup ? "Create account" : isReset ? "Send reset link" : "Sign in"}
                  </button>
                </form>

                {statusMessage && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="text-[12px] bg-[#f0f5f9] text-[#42566a] px-3 py-2.5 rounded-[10px] mt-3"
                  >
                    {statusMessage}
                  </div>
                )}

                <p className="text-center text-[12px] text-[#6b7076] mt-[18px] mb-0">
                  Connect your account to access your Foundry workspace. Google permissions are requested only when needed.
                </p>

                {onContinueAsGuest && !isReset && (
                  <button
                    type="button"
                    onClick={onContinueAsGuest}
                    className="w-full mt-3 border border-[#d8dce0] bg-white hover:bg-[#f5f8fc] text-[#202124] rounded-[28px] py-2.5 px-4 text-[13px] font-semibold cursor-pointer transition-colors focus-visible:outline-3 focus-visible:outline-[#70b9e8] focus-visible:outline-offset-3"
                  >
                    Continue as Guest
                  </button>
                )}

                <p className="text-center mt-[17px] mb-0 text-[14px] text-[#202328]">
                  <span>{mode === "login" ? "New to Foundry?" : "Already have an account?"}</span>{" "}
                  <button
                    type="button"
                    onClick={() => switchMode(mode === "login" ? "signup" : "login")}
                    className="border-0 p-0 bg-transparent text-[#272d36] underline underline-offset-3 text-[14px] cursor-pointer focus-visible:outline-3 focus-visible:outline-[#70b9e8] focus-visible:outline-offset-3"
                  >
                    {mode === "login" ? "Create an account" : "Sign in"}
                  </button>
                </p>
              </>
            )}
          </div>
        </section>

        <div className="text-center text-[#a4adb8] text-[11px] relative mt-[15px] tracking-[0.3px] select-none">
          FOUNDRY &nbsp;/&nbsp; SCHOOL PLATFORM
        </div>
      </div>
    </div>
  );
};
