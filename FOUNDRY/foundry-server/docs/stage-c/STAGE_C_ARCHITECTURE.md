# Foundry Education Server — Stage C Architecture

## 1. Architectural Scope & Foundations

Stage C expands the independent `FOUNDRY-SERVER` modular monolith by establishing authoritative academic structures that link institutions, departments, academic programs, courses, class sections, educators, and students.

### Foundational Principles Preserved
- **Modular Monolith**: All services operate in a cohesive, strongly-typed TypeScript codebase without microservice networking overhead or eventual consistency latency.
- **Relational Integrity**: Strict foreign key relationships across organizations, departments, terms, courses, sections, enrollments, and schedules.
- **Strict Multi-Tenant Isolation**: Every academic entity is tied to `organization_id`. Tenant context is authoritatively enforced at route middleware and service layers.
- **Role-Based Access Control (RBAC)**: Fine-grained permissions guard catalog modifications, section assignments, roster access, and schedule conflict resolution.
- **Authoritative System of Record**: Serves as the single source of truth for the Administration Portal, Educator Portal, and Foundry School Platform (student client).

---

## 2. Core Subsystems in Stage C

```
+-----------------------------------------------------------------------------------+
|                           FOUNDRY EDUCATION SERVER                                |
+-----------------------------------------------------------------------------------+
| [ES-C01] Academic Term Manager       | Academic Years, Terms, Grading Periods     |
| [ES-C02] Academic Program Manager    | Degrees, Credentials, Cohort Associations  |
| [ES-C03] Course Catalog & DAG        | Courses, Credit Values, Prerequisites      |
| [ES-C04] Class Section Manager       | Section Offerings, Capacity, Statuses      |
| [ES-C05] Educator Assignment Manager | Instructors, TAs, Roster Permissions       |
| [ES-C06] Student Enrollment Manager  | Enrolled, Waitlisted, History Preservation |
| [ES-C07] Academic Scheduling         | Days of Week, Meeting Times, Conflict Detection
| [ES-C08] Curriculum Manager          | Modules, Learning Objectives, Visibility   |
| [ES-C09] Shared Academic API         | Admin Portal, Educator Portal, Student SPA |
| [ES-C10] Comprehensive Verification  | 50 Integration Scenarios (C01–C50)         |
+-----------------------------------------------------------------------------------+
```

---

## 3. Data Flow & Service Interactions

1. **Academic Structuring**: Institution Admins configure Academic Years and Terms (Semesters, Quarters, Trimesters, Summer Sessions) with defined enrollment windows and grading periods.
2. **Catalog Definition**: Academic Departments publish Courses with credit values, instructional hours, delivery formats, and prerequisite graphs. Prerequisite DAG traversal prevents circular dependencies.
3. **Term Offerings**: Course catalog entries are instantiated into Class Sections for specific terms and campuses with defined max capacities.
4. **Teaching Assignments**: Educators are assigned to sections with specific pedagogical roles (`primary_instructor`, `co_instructor`, `teaching_assistant`) and scoped permissions.
5. **Enrollment Processing**: Students enroll in open sections. The service enforces capacity constraints, routing excess applicants to waitlist status while idempotently handling repeat requests.
6. **Class Meetings & Scheduling**: Recurring meeting schedules are assigned to sections. Conflict detection evaluates overlaps across instructors, physical locations, and student schedules.
7. **Curriculum Delivery**: Educators draft and publish curriculum modules with concrete learning objectives. Draft modules remain hidden from students until published.

---

## 4. Integration Surface

- **Administration Portal**: Full CRUD access over academic years, terms, programs, courses, sections, and aggregate institution metrics.
- **Educator Portal**: Read and roster access scoped to assigned sections, curriculum authoring, and schedule views.
- **Foundry Student Platform (Client SPA)**: Read-only access to authorized enrolled courses, personal meeting schedules, and published curriculum modules.
