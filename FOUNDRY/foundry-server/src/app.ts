/**
 * Foundry Education Server — Express Application Factory
 * Configures middleware, API route mounting, CORS, and centralized error handling.
 */
import express, { Express, Request, Response, NextFunction } from "express";
import cors from "cors";
import healthRouter from "./routes/health.js";
import systemRouter from "./routes/system.js";
import authRouter from "./routes/auth.js";
import institutionsRouter from "./routes/institutions.js";
import studentsRouter from "./routes/students.js";
import educatorsRouter from "./routes/educators.js";
import permissionsRouter from "./routes/permissions.js";
import campusesRouter from "./routes/campuses.js";
import departmentsRouter from "./routes/departments.js";
import administratorsRouter from "./routes/administrators.js";
import policiesRouter from "./routes/policies.js";
import adminRouter from "./routes/admin.js";
import academicRouter from "./routes/academic.js";
import programsRouter from "./routes/programs.js";
import coursesRouter from "./routes/courses.js";
import sectionsRouter from "./routes/sections.js";
import enrollmentsRouter from "./routes/enrollments.js";
import schedulesRouter from "./routes/schedules.js";
import curriculumRouter from "./routes/curriculum.js";
import assignmentsRouter from "./routes/assignments.js";
import submissionsRouter from "./routes/submissions.js";
import gradebookRouter from "./routes/gradebook.js";
import rubricsRouter from "./routes/rubrics.js";
import feedbackRouter from "./routes/feedback.js";
import assessmentsRouter from "./routes/assessments.js";
import progressRouter from "./routes/progress.js";
import attendanceRouter from "./routes/attendance.js";
import materialsRouter from "./routes/materials.js";
import mediaRouter from "./routes/media.js";
import announcementsRouter from "./routes/announcements.js";
import calendarRouter from "./routes/calendar.js";
import messagingRouter from "./routes/messaging.js";
import discussionsRouter from "./routes/discussions.js";
import notificationsRouter from "./routes/notifications.js";
import supportRouter from "./routes/support.js";
import syncRouter from "./routes/sync.js";
import { config } from "./config/index.js";
import { diagnosticsService } from "./services/diagnostics.service.js";
import { errorHandler } from "./middleware/error_handler.js";

export function createApp(): Express {
  const app = express();

  // Basic security and parsing middleware
  app.disable("x-powered-by");

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
    next();
  });

  // Configurable CORS allowlist: strict in production, local loopback-friendly in dev/test
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (config.cors.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        if (
          config.env !== "production" &&
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
        ) {
          return callback(null, true);
        }
        return callback(new Error("CORS origin not permitted by server policy."), false);
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "X-Session-ID", "X-Foundry-App"],
    })
  );

  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true, limit: "10mb" }));

  // Audit / Request logging & Diagnostics telemetry
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on("finish", () => {
      const duration = Date.now() - start;
      diagnosticsService.recordHttpTelemetry(res.statusCode, duration);
      if (req.path !== "/health" && req.path !== "/ready") {
        console.log(`[HTTP] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${duration}ms)`);
      }
    });
    next();
  });

  // Maintenance mode gate for mutating academic writes (preserves health, system, auth, and admin recovery)
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (
      config.maintenanceMode &&
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      !req.path.startsWith("/api/v1/auth") &&
      !req.path.startsWith("/api/v1/admin") &&
      !req.path.startsWith("/api/v1/system")
    ) {
      return res.status(503).json({
        ok: false,
        status: "maintenance",
        error: config.maintenanceReason || "Server is in maintenance mode for scheduled operations.",
        timestamp: Date.now(),
      });
    }
    next();
  });

  // Root health/readiness endpoints (for handshake and orchestrator monitoring)
  app.use(healthRouter);

  // Mount API v1 router
  const apiV1 = express.Router();
  apiV1.use(healthRouter);
  apiV1.use(systemRouter);
  apiV1.use(authRouter);
  apiV1.use(institutionsRouter);
  apiV1.use(studentsRouter);
  apiV1.use(educatorsRouter);
  apiV1.use(permissionsRouter);
  apiV1.use(campusesRouter);
  apiV1.use(departmentsRouter);
  apiV1.use(administratorsRouter);
  apiV1.use(policiesRouter);
  apiV1.use(adminRouter);
  apiV1.use(academicRouter);
  apiV1.use(programsRouter);
  apiV1.use(coursesRouter);
  apiV1.use(sectionsRouter);
  apiV1.use(enrollmentsRouter);
  apiV1.use(schedulesRouter);
  apiV1.use(curriculumRouter);
  apiV1.use(assignmentsRouter);
  apiV1.use(submissionsRouter);
  apiV1.use(gradebookRouter);
  apiV1.use(rubricsRouter);
  apiV1.use(feedbackRouter);
  apiV1.use(assessmentsRouter);
  apiV1.use(progressRouter);
  apiV1.use(attendanceRouter);
  apiV1.use(materialsRouter);
  apiV1.use(mediaRouter);
  apiV1.use(announcementsRouter);
  apiV1.use(calendarRouter);
  apiV1.use(messagingRouter);
  apiV1.use(discussionsRouter);
  apiV1.use(notificationsRouter);
  apiV1.use(supportRouter);
  apiV1.use(syncRouter);

  app.use("/api/v1", apiV1);

  // Catch-all 404 handler
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      ok: false,
      error: `Endpoint not found: ${req.method} ${req.originalUrl}`,
      timestamp: Date.now(),
    });
  });

  // Global centralized error handler
  app.use(errorHandler);

  return app;
}
