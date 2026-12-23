/**
 * Foundry Education Server — Server Bootstrap & Lifecycle
 * Initializes relational database, applies migrations, enforces production security checks,
 * conditionally seeds demonstration data, and starts HTTP listener.
 */
import http from "node:http";
import { config, validateSecurityConfiguration } from "./config/index.js";
import { db } from "./database/index.js";
import { runMigrations } from "./database/migrations/migrator.js";
import { seedDemoData } from "./database/seed/demo_seed.js";
import { createApp } from "./app.js";

async function bootstrap() {
  console.log("=================================================");
  console.log(`   FOUNDRY EDUCATION SERVER — v${config.version}   `);
  console.log("=================================================");
  console.log(`[Bootstrap] Environment: ${config.env} (mode=${config.mode})`);
  console.log(`[Bootstrap] Target Driver: ${config.database.driver}`);

  const secValidation = validateSecurityConfiguration();
  for (const w of secValidation.warnings) {
    console.warn(`[Security Warning] ${w}`);
  }
  if (!secValidation.valid) {
    for (const err of secValidation.criticalIssues) {
      console.error(`[Security Configuration Error] ${err}`);
    }
    throw new Error(`Refusing startup due to critical security configuration errors: ${secValidation.criticalIssues.join("; ")}`);
  }

  // 1. Initialize Database
  await db.initialize();

  // 2. Run Database Migrations
  const migrationResult = await runMigrations();
  console.log(
    `[Bootstrap] Database migrations verified (${migrationResult.total} total, ${migrationResult.applied.length} applied).`
  );

  // 3. Seed Demonstration Data only when configured (disabled by default in production)
  if (config.demo.autoSeed) {
    await seedDemoData();
  } else {
    console.log("[Bootstrap] Automatic demonstration seeding disabled (production/explicit opt-out).");
  }

  // 4. Create and start HTTP Application
  const app = createApp();
  const server = http.createServer(app);

  server.listen(config.port, config.host, () => {
    console.log(`[Bootstrap] Foundry Education Server running on http://${config.host}:${config.port}`);
    console.log(`[Bootstrap] Ready to receive client connections and authentications.`);
  });

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    console.log(`\n[Bootstrap] Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      try {
        await db.close();
        console.log("[Bootstrap] Database connections closed.");
        process.exit(0);
      } catch (err) {
        console.error("[Bootstrap] Error during database shutdown:", err);
        process.exit(1);
      }
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  console.error("[Bootstrap] Fatal startup error:", err);
  process.exit(1);
});
