/**
 * Foundry Stage 3 — Centralized Google OAuth Manager
 * Implements client-side Google OAuth 2.0 via Firebase Auth with GoogleAuthProvider.
 * STRICT SECURITY:
 *  - Access tokens are stored exclusively in-memory (never in localStorage/sessionStorage).
 *  - Connected status is NEVER reported as true until live token verification succeeds.
 *  - Never exposes raw OAuth access tokens to sandboxed iframes.
 */
import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  setPersistence,
  browserLocalPersistence,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User,
} from "firebase/auth";
import { firebaseConfig } from "../../config/firebaseConfig";
import { diagnosticsManager } from "../DiagnosticsManager";

export interface GoogleServiceAuthorization {
  id: string;
  name: string;
  description: string;
  scopes: string[];
  authorized: boolean;
}

export interface GoogleAccountState {
  authInitialized: boolean;
  accountAuthenticated: boolean;
  uid: string | null;
  authProvider: string | null;
  connected: boolean;
  verified: boolean;
  verifiedAt: number | null;
  verificationError: string | null;
  email: string | null;
  accountEmail: string | null;
  displayName: string | null;
  photoUrl: string | null;
  scopes: string[];
  tokenExpiresAt: number | null;
  tokenExpired: boolean;
  projectId: string;
  clientId: string;
}

export interface AuthActionResult {
  ok: boolean;
  authenticated: boolean;
  message: string;
  state: GoogleAccountState;
  error?: string;
}

export type ServiceConnectivityStatus = "working" | "failed" | "blocked" | "unconfigured";

export interface ServiceProbeResult {
  id: string;
  name: string;
  status: ServiceConnectivityStatus;
  httpStatus?: number;
  message: string;
  checkedAt: number;
}

export const WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/documents.readonly",
  "https://www.googleapis.com/auth/documents",
  "https://www.googleapis.com/auth/presentations.readonly",
  "https://www.googleapis.com/auth/presentations",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/calendar.events.readonly",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/tasks.readonly",
  "https://www.googleapis.com/auth/tasks",
  "https://www.googleapis.com/auth/forms.body",
  "https://www.googleapis.com/auth/forms.responses.readonly",
  "https://www.googleapis.com/auth/classroom.courses.readonly",
  "https://www.googleapis.com/auth/classroom.coursework.me.readonly",
  "https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly",
  "https://www.googleapis.com/auth/classroom.announcements.readonly",
  "https://www.googleapis.com/auth/classroom.student-submissions.me.readonly",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/youtube",
] as const;

export const WORKSPACE_SERVICES: Record<
  string,
  { name: string; description: string; requiredScopes: string[]; anyScopeSufficient?: boolean }
> = {
  drive: {
    name: "Google Drive",
    description: "Browse, search, export, and import authorized files into Knowledge Base.",
    requiredScopes: [
      "https://www.googleapis.com/auth/drive.file",
      "https://www.googleapis.com/auth/drive.readonly",
    ],
    anyScopeSufficient: true,
  },
  picker: {
    name: "Google Picker",
    description: "Interactive Google Drive file and folder selector for Study Tools.",
    requiredScopes: [
      "https://www.googleapis.com/auth/drive.file",
      "https://www.googleapis.com/auth/drive.metadata.readonly",
    ],
  },
  docs: {
    name: "Google Docs",
    description: "Read study materials and export formatted study guides.",
    requiredScopes: ["https://www.googleapis.com/auth/documents"],
  },
  slides: {
    name: "Google Slides",
    description: "Read presentations and export generated decks from Essay to Slides.",
    requiredScopes: ["https://www.googleapis.com/auth/presentations"],
  },
  sheets: {
    name: "Google Sheets",
    description: "Import flashcards or choice boards and export progress spreadsheets.",
    requiredScopes: ["https://www.googleapis.com/auth/spreadsheets"],
  },
  calendar: {
    name: "Google Calendar",
    description: "Sync course deadlines, exams, and study blocks.",
    requiredScopes: [
      "https://www.googleapis.com/auth/calendar.events",
      "https://www.googleapis.com/auth/calendar.readonly",
    ],
  },
  tasks: {
    name: "Google Tasks",
    description: "Create, complete, and sync academic tasks with Countdown & Command Center.",
    requiredScopes: ["https://www.googleapis.com/auth/tasks"],
  },
  forms: {
    name: "Google Forms",
    description: "Create practice quizzes and Choice Board surveys and inspect responses.",
    requiredScopes: [
      "https://www.googleapis.com/auth/forms.body",
      "https://www.googleapis.com/auth/forms.responses.readonly",
    ],
  },
  classroom: {
    name: "Google Classroom",
    description: "Read-only import of enrolled courses, coursework, materials, and announcements.",
    requiredScopes: [
      "https://www.googleapis.com/auth/classroom.courses.readonly",
      "https://www.googleapis.com/auth/classroom.coursework.me.readonly",
      "https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly",
      "https://www.googleapis.com/auth/classroom.announcements.readonly",
    ],
    anyScopeSufficient: true,
  },
  gmail: {
    name: "Gmail",
    description: "Read-only academic reminder and course email scanning in Command Center.",
    requiredScopes: ["https://www.googleapis.com/auth/gmail.readonly"],
  },
  youtube: {
    name: "YouTube",
    description: "Search educational videos, import playlists, and export study playlists to your account.",
    requiredScopes: [
      "https://www.googleapis.com/auth/youtube.readonly",
      "https://www.googleapis.com/auth/youtube",
    ],
    anyScopeSufficient: true,
  },
};

export class GoogleOAuthManager {
  private app: any = null;
  private auth: any = null;
  // STRICT IN-MEMORY TOKEN CACHE: Never stored in localStorage/sessionStorage
  private inMemoryAccessToken: string | null = null;
  private tokenExpiresAt: number | null = null;
  private authorizedScopes: Set<string> = new Set();
  private currentUser: User | null = null;
  private authInitialized = false;
  private verified = false;
  private verifiedAt: number | null = null;
  private verificationError: string | null = null;
  private listeners: Set<(state: GoogleAccountState) => void> = new Set();
  private lastDiagnostics: ServiceProbeResult[] = [];

  constructor() {
    this.initFirebase();
    this.updateDiagnosticsMetric();
  }

  private initFirebase() {
    try {
      this.app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
      this.auth = getAuth(this.app);
      setPersistence(this.auth, browserLocalPersistence).catch((err) => {
        console.warn("[GoogleOAuthManager] Failed to set browserLocalPersistence:", err);
      });

      onAuthStateChanged(this.auth, (user) => {
        this.authInitialized = true;
        this.currentUser = user;
        if (!user) {
          this.clearCredentials();
        }
        this.notify();
      });
    } catch (err: any) {
      this.authInitialized = true;
      this.verificationError = err?.message || "Firebase Auth initialization failed";
      console.warn("[GoogleOAuthManager] Firebase initialization error:", err);
    }
  }

  private clearCredentials() {
    this.inMemoryAccessToken = null;
    this.tokenExpiresAt = null;
    this.authorizedScopes.clear();
    this.verified = false;
    this.verifiedAt = null;
  }

  public isConfigured(): boolean {
    return Boolean(
      firebaseConfig?.apiKey &&
        firebaseConfig?.authDomain &&
        firebaseConfig?.projectId &&
        firebaseConfig?.oAuthClientId
    );
  }

  public subscribe(cb: (state: GoogleAccountState) => void): () => void {
    this.listeners.add(cb);
    cb(this.getState());
    return () => this.listeners.delete(cb);
  }

  private updateDiagnosticsMetric() {
    const state = this.getState();
    diagnosticsManager.reportMetric({
      id: "google_workspace_auth",
      name: "Google Workspace OAuth",
      status: !this.isConfigured()
        ? "error"
        : state.connected && state.verified
        ? "healthy"
        : state.verificationError
        ? "warning"
        : "unverified",
      verified: Boolean(state.connected && state.verified),
      value:
        state.connected && state.verified
          ? `Connected (${state.email}) · ${state.scopes.length} scopes verified`
          : state.tokenExpired
          ? "Session expired — sign in required"
          : this.isConfigured()
          ? "Not connected (awaiting Google sign-in)"
          : "OAuth config missing",
      message: state.verificationError || `Project ${firebaseConfig.projectId}`,
      timestamp: state.verifiedAt || Date.now(),
    });
  }

  private notify() {
    this.updateDiagnosticsMetric();
    const state = this.getState();
    this.listeners.forEach((cb) => {
      try {
        cb(state);
      } catch {}
    });
  }

  public getState(): GoogleAccountState {
    const isExpired = this.tokenExpiresAt !== null && Date.now() > this.tokenExpiresAt;
    const hasToken = Boolean(this.inMemoryAccessToken && !isExpired);
    const connected = Boolean(this.currentUser && hasToken && this.verified);
    const email = this.currentUser?.email || null;
    const providerId = this.currentUser?.providerData?.[0]?.providerId || null;
    return {
      authInitialized: this.authInitialized,
      accountAuthenticated: Boolean(this.currentUser),
      uid: this.currentUser?.uid || null,
      authProvider: providerId,
      connected,
      verified: this.verified && hasToken,
      verifiedAt: this.verifiedAt,
      verificationError: this.verificationError,
      email,
      accountEmail: email,
      displayName: this.currentUser?.displayName || null,
      photoUrl: this.currentUser?.photoURL || null,
      scopes: Array.from(this.authorizedScopes),
      tokenExpiresAt: this.tokenExpiresAt,
      tokenExpired: isExpired,
      projectId: firebaseConfig.projectId || "",
      clientId: firebaseConfig.oAuthClientId || "",
    };
  }

  /**
   * Get the verified in-memory access token (or null if unauthenticated, unverified, or expired)
   */
  public getAccessToken(): string | null {
    if (this.tokenExpiresAt !== null && Date.now() > this.tokenExpiresAt) {
      this.verified = false;
      this.verificationError = "Google OAuth token expired. Please sign in again.";
      return null;
    }
    if (!this.inMemoryAccessToken) return null;
    return this.inMemoryAccessToken;
  }

  /**
   * Live token verification against Google's tokeninfo endpoint.
   * Never reports connected=true unless Google confirms the token is active.
   */
  public async verifyConnection(): Promise<{ ok: boolean; state: GoogleAccountState; error?: string }> {
    const token = this.getAccessToken();
    if (!token) {
      this.verified = false;
      this.verificationError = this.currentUser
        ? "Access token missing or expired in memory. Re-authentication required."
        : "Not signed in to Google.";
      this.notify();
      return { ok: false, state: this.getState(), error: this.verificationError };
    }

    try {
      const resp = await fetch(
        `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(token)}`
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || data.error) {
        this.verified = false;
        this.verificationError = data.error_description || data.error || `Token check failed (HTTP ${resp.status})`;
        if (resp.status === 400 || resp.status === 401) {
          this.clearCredentials();
        }
        this.notify();
        return { ok: false, state: this.getState(), error: this.verificationError || undefined };
      }

      const grantedScopes = typeof data.scope === "string" ? data.scope.split(/\s+/).filter(Boolean) : [];
      if (grantedScopes.length > 0) {
        this.authorizedScopes = new Set(grantedScopes);
      }
      if (typeof data.expires_in === "string" || typeof data.expires_in === "number") {
        const ttlSec = Math.max(60, Number(data.expires_in) - 30);
        this.tokenExpiresAt = Date.now() + ttlSec * 1000;
      }

      this.verified = true;
      this.verifiedAt = Date.now();
      this.verificationError = null;
      this.notify();
      return { ok: true, state: this.getState() };
    } catch (e: any) {
      this.verified = false;
      this.verificationError = e?.message || "Network failure verifying Google OAuth token.";
      this.notify();
      return { ok: false, state: this.getState(), error: this.verificationError || undefined };
    }
  }

  /**
   * Sign in with Google using popup, request minimal Workspace scopes, and verify connectivity live.
   */
  public async signIn(options?: { extraScopes?: string[]; forceConsent?: boolean }): Promise<{
    ok: boolean;
    state: GoogleAccountState;
    error?: string;
  }> {
    if (!this.isConfigured()) {
      const err = "Google OAuth client configuration is missing. Set VITE_GOOGLE_OAUTH_CLIENT_ID and the VITE_FIREBASE_* values in .env.";
      this.verificationError = err;
      this.notify();
      return { ok: false, state: this.getState(), error: err };
    }
    if (!this.auth) {
      return { ok: false, state: this.getState(), error: "Firebase Auth is not initialized." };
    }

    try {
      const provider = new GoogleAuthProvider();
      const targetScopes = new Set<string>([...WORKSPACE_SCOPES, ...(options?.extraScopes || [])]);
      for (const scope of targetScopes) {
        provider.addScope(scope);
      }
      provider.setCustomParameters({
        prompt: options?.forceConsent ? "consent select_account" : "select_account",
      });

      const result = await signInWithPopup(this.auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);

      if (!credential?.accessToken) {
        this.clearCredentials();
        this.verificationError = "Google sign-in succeeded without an OAuth access token.";
        this.notify();
        return { ok: false, state: this.getState(), error: this.verificationError };
      }

      this.currentUser = result.user;
      this.inMemoryAccessToken = credential.accessToken;
      this.tokenExpiresAt = Date.now() + 3500 * 1000;

      // Immediately verify token and inspect actually granted scopes from Google
      return await this.verifyConnection();
    } catch (e: any) {
      this.clearCredentials();
      this.verificationError = e?.message || "Google authentication was cancelled or failed.";
      this.notify();
      return {
        ok: false,
        state: this.getState(),
        error: this.verificationError || undefined,
      };
    }
  }

  private mapAuthError(err: any, fallback: string): string {
    const code = typeof err?.code === "string" ? err.code : "";
    switch (code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "Invalid email or password.";
      case "auth/email-already-in-use":
        return "An account with this email already exists.";
      case "auth/weak-password":
        return "Password must be at least 8 characters.";
      case "auth/invalid-email":
        return "Enter a valid email address.";
      case "auth/operation-not-allowed":
        return "This sign-in provider is not enabled in Firebase Authentication for this project.";
      case "auth/popup-closed-by-user":
      case "auth/cancelled-popup-request":
        return "Google sign-in was cancelled before completing authentication.";
      case "auth/popup-blocked":
        return "Pop-up was blocked by your browser. Allow pop-ups and try again.";
      case "auth/unauthorized-domain":
        return "This domain is not authorized in Firebase Authentication settings.";
      case "auth/too-many-requests":
        return "Too many attempts. Please wait a moment and try again.";
      case "auth/network-request-failed":
        return "Network error communicating with authentication service.";
      default:
        return err?.message || fallback;
    }
  }

  /**
   * Basic Google Sign-In for account authentication only (identity profile/email).
   * Does NOT request Google Workspace API scopes; Workspace permissions remain separate.
   */
  public async signInBasicWithGoogle(): Promise<AuthActionResult> {
    if (!this.auth) {
      const msg = "Firebase Authentication is not initialized.";
      return { ok: false, authenticated: false, message: msg, error: msg, state: this.getState() };
    }
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const result = await signInWithPopup(this.auth, provider);
      this.currentUser = result.user;
      this.authInitialized = true;
      // Preserve separation: basic Google login does not grant Workspace API scopes
      this.clearCredentials();
      this.verificationError = null;
      this.notify();
      const nameOrEmail = result.user.displayName || result.user.email || "Google account";
      return {
        ok: true,
        authenticated: true,
        message: `Signed in as ${nameOrEmail}.`,
        state: this.getState(),
      };
    } catch (err: any) {
      const msg = this.mapAuthError(err, "Google sign-in failed.");
      return { ok: false, authenticated: Boolean(this.currentUser), message: msg, error: msg, state: this.getState() };
    }
  }

  /**
   * Sign in with email and password via Firebase Authentication.
   */
  public async signInWithEmail(email: string, password: string): Promise<AuthActionResult> {
    if (!this.auth) {
      const msg = "Firebase Authentication is not initialized.";
      return { ok: false, authenticated: false, message: msg, error: msg, state: this.getState() };
    }
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      const msg = "Enter both your email address and password.";
      return { ok: false, authenticated: Boolean(this.currentUser), message: msg, error: msg, state: this.getState() };
    }
    try {
      const result = await signInWithEmailAndPassword(this.auth, cleanEmail, password);
      this.currentUser = result.user;
      this.authInitialized = true;
      this.clearCredentials();
      this.verificationError = null;
      this.notify();
      return {
        ok: true,
        authenticated: true,
        message: `Signed in as ${result.user.displayName || result.user.email || cleanEmail}.`,
        state: this.getState(),
      };
    } catch (err: any) {
      const msg = this.mapAuthError(err, "Unable to sign in with email and password.");
      return { ok: false, authenticated: Boolean(this.currentUser), message: msg, error: msg, state: this.getState() };
    }
  }

  /**
   * Create a new Foundry account using Firebase email/password authentication.
   */
  public async createAccountWithEmail(input: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
  }): Promise<AuthActionResult> {
    if (!this.auth) {
      const msg = "Firebase Authentication is not initialized.";
      return { ok: false, authenticated: false, message: msg, error: msg, state: this.getState() };
    }
    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    const cleanEmail = input.email.trim();
    if (!firstName || !lastName) {
      const msg = "Enter both your first and last name.";
      return { ok: false, authenticated: Boolean(this.currentUser), message: msg, error: msg, state: this.getState() };
    }
    if (!cleanEmail) {
      const msg = "Enter a valid email address.";
      return { ok: false, authenticated: Boolean(this.currentUser), message: msg, error: msg, state: this.getState() };
    }
    if (!input.password || input.password.length < 8) {
      const msg = "Password must be at least 8 characters.";
      return { ok: false, authenticated: Boolean(this.currentUser), message: msg, error: msg, state: this.getState() };
    }

    try {
      const result = await createUserWithEmailAndPassword(this.auth, cleanEmail, input.password);
      const displayName = `${firstName} ${lastName}`.trim();
      await updateProfile(result.user, { displayName });
      this.currentUser = this.auth.currentUser || result.user;
      this.authInitialized = true;
      this.clearCredentials();
      this.verificationError = null;
      this.notify();
      return {
        ok: true,
        authenticated: true,
        message: `Account created for ${displayName}.`,
        state: this.getState(),
      };
    } catch (err: any) {
      const msg = this.mapAuthError(err, "Unable to create account.");
      return { ok: false, authenticated: Boolean(this.currentUser), message: msg, error: msg, state: this.getState() };
    }
  }

  /**
   * Send a Firebase password recovery email.
   */
  public async sendPasswordRecovery(email: string): Promise<AuthActionResult> {
    if (!this.auth) {
      const msg = "Firebase Authentication is not initialized.";
      return { ok: false, authenticated: Boolean(this.currentUser), message: msg, error: msg, state: this.getState() };
    }
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      const msg = "Enter your email address to receive a password reset link.";
      return { ok: false, authenticated: Boolean(this.currentUser), message: msg, error: msg, state: this.getState() };
    }
    try {
      await sendPasswordResetEmail(this.auth, cleanEmail);
      return {
        ok: true,
        authenticated: Boolean(this.currentUser),
        message: `Password reset email sent to ${cleanEmail}. Check your inbox.`,
        state: this.getState(),
      };
    } catch (err: any) {
      const msg = this.mapAuthError(err, "Unable to send password reset email.");
      return { ok: false, authenticated: Boolean(this.currentUser), message: msg, error: msg, state: this.getState() };
    }
  }

  /**
   * Disconnect and clear in-memory token cache
   */
  public async signOut(): Promise<void> {
    try {
      if (this.auth) {
        await firebaseSignOut(this.auth);
      }
    } catch {}
    this.clearCredentials();
    this.currentUser = null;
    this.verificationError = null;
    this.lastDiagnostics = [];
    this.notify();
  }

  public getServiceAuthorizations(): GoogleServiceAuthorization[] {
    const state = this.getState();
    const ready = state.connected && state.verified;
    return Object.entries(WORKSPACE_SERVICES).map(([id, meta]) => {
      const hasScopes = meta.anyScopeSufficient
        ? meta.requiredScopes.some((s) => this.authorizedScopes.has(s))
        : meta.requiredScopes.every((s) => this.authorizedScopes.has(s));
      return {
        id,
        name: meta.name,
        description: meta.description,
        scopes: meta.requiredScopes,
        authorized: ready && hasScopes,
      };
    });
  }

  public isServiceAuthorized(serviceId: string): boolean {
    const state = this.getState();
    if (!state.connected || !state.verified) return false;
    const meta = WORKSPACE_SERVICES[serviceId];
    if (!meta) return false;
    return meta.anyScopeSufficient
      ? meta.requiredScopes.some((s) => this.authorizedScopes.has(s))
      : meta.requiredScopes.every((s) => this.authorizedScopes.has(s));
  }

  public getLastDiagnostics(): ServiceProbeResult[] {
    return [...this.lastDiagnostics];
  }

  public setLastDiagnostics(results: ServiceProbeResult[]) {
    this.lastDiagnostics = [...results];
    this.notify();
  }
}

export const googleOAuthManager = new GoogleOAuthManager();
