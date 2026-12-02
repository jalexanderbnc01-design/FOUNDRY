/**
 * Foundry Education Server — Deterministic Demonstration Reset Utility (ES-F10)
 * Wipes runtime DB state, re-runs all migrations, and deterministically re-seeds SUT + NIS.
 * Explicitly disabled in NODE_ENV=production unless ALLOW_DEMO_SEED_IN_PROD=true.
 */
import fs from "node:fs";
import path from "node:path";
import { config } from "../../config/index.js";
import { db } from "../index.js";
import { runMigrations } from "../migrations/migrator.js";
import { seedDemoData } from "./demo_seed.js";

export async function resetDemoDatabase(): Promise<{
  resetAt: number;
  migrationsApplied: number;
  organizations: number;
  users: number;
  courses: number;
  sections: number;
  assignments: number;
  grades: number;
}> {
  if (config.env === "production" && process.env.ALLOW_DEMO_SEED_IN_PROD !== "true") {
    throw new Error("Refusing to reset database to demonstration seed in production environment.");
  }

  await db.close();

  const dbPath = path.resolve(config.database.sqlitePath);
  for (const suffix of ["", "-wal", "-shm"]) {
    const file = `${dbPath}${suffix}`;
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }

  await db.initialize();
  const migResult = await runMigrations();
  await seedDemoData();

  const orgs = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM organizations;");
  const users = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM users;");
  const courses = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM courses;");
  const sections = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM class_sections;");
  const assignments = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM assignments;");
  const grades = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM gradebook_entries;");

  return {
    resetAt: Date.now(),
    migrationsApplied: migResult.total,
    organizations: orgs?.c ?? 0,
    users: users?.c ?? 0,
    courses: courses?.c ?? 0,
    sections: sections?.c ?? 0,
    assignments: assignments?.c ?? 0,
    grades: grades?.c ?? 0,
  };
}

if (process.argv[1] && process.argv[1].endsWith("reset_demo.ts")) {
  resetDemoDatabase()
    .then((summary) => {
      console.log("[DemoReset] Complete:", JSON.stringify(summary));
      process.exit(0);
    })
    .catch((err) => {
      console.error("[DemoReset] Failed:", err);
      process.exit(1);
    });
}
