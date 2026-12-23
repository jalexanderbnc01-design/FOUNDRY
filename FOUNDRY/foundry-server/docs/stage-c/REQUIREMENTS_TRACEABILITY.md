# Foundry Education Server — Stage C Requirements Traceability

## Requirements Traceability Matrix

This matrix maps each requirement from the Stage C specification (Phases ES-C01 through ES-C10) to the implementing source code, database tables, and automated test scenarios.

| Phase | Requirement Description | Implementation Files | Database Entities | Test Scenarios |
| :--- | :--- | :--- | :--- | :--- |
| **ES-C01** | Academic Years, Terms, and Grading Periods | `src/services/academic.service.ts`<br>`src/routes/academic.ts` | `academic_years`<br>`academic_terms`<br>`grading_periods` | C01, C02, C03, C04, C05 |
| **ES-C02** | Academic Programs & Student Associations | `src/services/program.service.ts`<br>`src/routes/programs.ts` | `academic_programs`<br>`student_programs` | C06, C07 |
| **ES-C03** | Course Catalog & Prerequisite Cycle Check | `src/services/course.service.ts`<br>`src/routes/courses.ts` | `courses`<br>`course_prerequisites` | C08, C09, C10, C11, C12 |
| **ES-C04** | Class Section Offerings & Statuses | `src/services/section.service.ts`<br>`src/routes/sections.ts` | `class_sections` | C13, C14 |
| **ES-C05** | Educator Assignments & Rosters | `src/services/section.service.ts`<br>`src/routes/sections.ts` | `section_educators` | C15, C16, C17, C38, C39, C40 |
| **ES-C06** | Student Enrollment, Capacity & Waitlisting | `src/services/enrollment.service.ts`<br>`src/routes/enrollments.ts` | `enrollments` | C18, C19, C20, C21, C22, C23, C24, C25, C26 |
| **ES-C07** | Timetables & Conflict Detection | `src/services/schedule.service.ts`<br>`src/routes/schedules.ts` | `class_schedules` | C27, C28, C29, C30, C31 |
| **ES-C08** | Curriculum Modules & Objectives | `src/services/curriculum.service.ts`<br>`src/routes/curriculum.ts` | `curriculum_modules` | C32, C33, C34, C35 |
| **ES-C09** | Shared Platform & Portal Endpoints | `src/routes/sections.ts`<br>`src/routes/enrollments.ts`<br>`src/routes/admin.ts` | Multiple | C36, C37, C41, C42, C43, C44 |
| **ES-C10** | Migrations, Types, Testing & OpenAPI | `src/database/migrations/003_stage_c_schema.sql`<br>`tests/stage_c_integration.test.ts`<br>`OPENAPI.yaml` | `schema_migrations` | C45, C46, C47, C48, C49, C50 |
