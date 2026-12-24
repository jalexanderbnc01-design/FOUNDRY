// Deployment-specific Firebase web configuration, read from environment settings.
// Set the VITE_FIREBASE_* and VITE_GOOGLE_OAUTH_CLIENT_ID values in a local .env file
// (see .env.example). Vite inlines them at build time. Leaving them empty keeps
// Google sign-in unconfigured; nothing else in the app depends on them.
export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket: string;
  messagingSenderId: string;
  measurementId: string;
  oAuthClientId: string;
  recaptchaSiteKey: string;
}

const env: Record<string, string | undefined> = (import.meta as any).env ?? {};

export const firebaseConfig: FirebaseWebConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY ?? "",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: env.VITE_FIREBASE_PROJECT_ID ?? "",
  appId: env.VITE_FIREBASE_APP_ID ?? "",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET ?? "",
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? "",
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID ?? "",
  oAuthClientId: env.VITE_GOOGLE_OAUTH_CLIENT_ID ?? "",
  recaptchaSiteKey: env.VITE_RECAPTCHA_SITE_KEY ?? "",
};
