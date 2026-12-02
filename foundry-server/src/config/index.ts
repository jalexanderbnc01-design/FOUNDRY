/**
 * Foundry Education Server — Configuration Module
 * Loads, validates, and exports environment configuration across dev, test, demo, and production modes.
 */
import dotenv from "dotenv";
import path from "node:path";
import crypto from "node:crypto";

dotenv.config();

export type DeploymentMode = "development" | "production" | "test" | "demo";

export interface ServerConfig {
  env: "development" | "production" | "test";
  mode: DeploymentMode;
  version: string;
  apiVersion: string;
  openApiVersion: string;
  protocolVersion: string;
  port: number;
  host: string;
  maintenanceMode: boolean;
  maintenanceReason: string | null;
  database: {
    driver: "sqlite" | "postgres";
    url?: string;
    sqlitePath: string;
    backupDir: string;
    uploadsDir: string;
  };
  jwt: {
    secret: string;
    previousSecret?: string;
    issuer: string;
    audience: string;
    expiresInSeconds: number;
    refreshExpiresInSeconds: number;
    usingEphemeralFallback: boolean;
    hasPlaceholderSecret: boolean;
  };
  cors: {
    allowedOrigins: string[];
  };
  rateLimit: {
    windowMs: number;
    maxRequestsPerWindow: number;
  };
  demo: {
    autoSeed: boolean;
    allowResetEndpoint: boolean;
  };
}

const KNOWN_PLACEHOLDER_SECRETS = new Set([
  "change_this_to_a_secure_random_string_in_production",
  "foundry_edu_dev_secret_replace_in_production_394812304918230948120394812304",
  "secret",
  "changeme",
  "jwt_secret",
]);

const fallbackSecret = crypto.randomBytes(32).toString("hex");
const rawNodeEnv = (process.env.NODE_ENV || "development").toLowerCase();
const normalizedEnv: "development" | "production" | "test" =
  rawNodeEnv === "production" ? "production" : rawNodeEnv === "test" ? "test" : "development";

const rawMode = (process.env.SERVER_MODE || rawNodeEnv || "development").toLowerCase();
const normalizedMode: DeploymentMode =
  rawMode === "production"
    ? "production"
    : rawMode === "test"
      ? "test"
      : rawMode === "demo"
        ? "demo"
        : "development";

const configuredSecret = process.env.JWT_SECRET?.trim() || "";
const usingEphemeralFallback = configuredSecret.length === 0;
const hasPlaceholderSecret =
  configuredSecret.length > 0 &&
  (KNOWN_PLACEHOLDER_SECRETS.has(configuredSecret) || configuredSecret.length < 32);

export const config: ServerConfig = {
  env: normalizedEnv,
  mode: normalizedMode,
  version: process.env.APP_VERSION || "1.0.0-rc.1",
  apiVersion: process.env.API_VERSION || "1.5.0",
  openApiVersion: "1.5.0",
  protocolVersion: "1.1.0",
  // In development/test default to 4000 to avoid conflicting with container proxy on 8080 or client on 3000
  port: Number(process.env.PORT) || 4000,
  host: process.env.HOST || "0.0.0.0",
  maintenanceMode: process.env.MAINTENANCE_MODE === "true",
  maintenanceReason: process.env.MAINTENANCE_REASON?.trim() || null,
  database: {
    driver: (process.env.DATABASE_DRIVER as any) || "sqlite",
    url: process.env.DATABASE_URL,
    sqlitePath: process.env.SQLITE_DB_PATH || path.resolve(process.cwd(), "data/foundry_education.db"),
    backupDir: process.env.BACKUP_DIR || path.resolve(process.cwd(), "data/backups"),
    uploadsDir: process.env.UPLOADS_DIR || path.resolve(process.cwd(), "data/uploads"),
  },
  jwt: {
    secret: configuredSecret || fallbackSecret,
    previousSecret: process.env.JWT_PREVIOUS_SECRET?.trim() || undefined,
    issuer: process.env.JWT_ISSUER || "foundry-education-server",
    audience: process.env.JWT_AUDIENCE || "foundry-ecosystem",
    expiresInSeconds: Number(process.env.JWT_EXPIRES_IN) || 900, // 15 mins
    refreshExpiresInSeconds: Number(process.env.REFRESH_TOKEN_EXPIRES_IN) || 604800, // 7 days
    usingEphemeralFallback,
    hasPlaceholderSecret,
  },
  cors: {
    allowedOrigins: (process.env.CORS_ORIGINS || "http://localhost:3000,http://127.0.0.1:3000")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  },
  rateLimit: {
    windowMs: 60 * 1000, // 1 minute
    maxRequestsPerWindow: Number(process.env.RATE_LIMIT_MAX) || 120,
  },
  demo: {
    autoSeed:
      normalizedEnv === "production"
        ? process.env.ALLOW_DEMO_SEED_IN_PROD === "true"
        : process.env.DEMO_AUTO_SEED !== "false",
    allowResetEndpoint:
      normalizedEnv !== "production" && process.env.ALLOW_DEMO_RESET !== "false",
  },
};

export function validateSecurityConfiguration(): {
  valid: boolean;
  warnings: string[];
  criticalIssues: string[];
} {
  const warnings: string[] = [];
  const criticalIssues: string[] = [];

  if (config.jwt.usingEphemeralFallback) {
    if (config.env === "production") {
      criticalIssues.push("JWT_SECRET is not configured in production environment.");
    } else {
      warnings.push("JWT_SECRET not set; using ephemeral development fallback secret.");
    }
  } else if (config.jwt.hasPlaceholderSecret) {
    if (config.env === "production") {
      criticalIssues.push("JWT_SECRET uses an insecure placeholder or is shorter than 32 characters.");
    } else {
      warnings.push("JWT_SECRET appears to be a default development placeholder.");
    }
  }

  if (config.database.driver !== "sqlite") {
    criticalIssues.push(
      `DATABASE_DRIVER='${config.database.driver}' is not operational in this build; only 'sqlite' (node:sqlite WAL) is implemented.`
    );
  }

  return {
    valid: criticalIssues.length === 0,
    warnings,
    criticalIssues,
  };
}
