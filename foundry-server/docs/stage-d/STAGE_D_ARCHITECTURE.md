# Foundry Education Server — Stage D Architecture

## 1. Architectural Scope & Foundations

Stage D transforms the independent `FOUNDRY-SERVER` modular monolith into a full-featured, authoritative Learning Management System (LMS) backend covering Phases ES-D01 through ES-D10 while preserving all Stage A, B, and C capabilities.

### Preserved Foundations
- **Modular Monolith**: All LMS domains operate inside a single strongly-typed TypeScript Express runtime backed by native SQLite (`node:sqlite`) with deterministic ACID transactions.
- **Class Section Boundary**: `class_sections` remains the primary organizational boundary for coursework, submissions, grading policies, gradebooks, assessments, and classroom analytics.
- **Strict Multi-Tenant Isolation**: Every Stage D table (`assignments`, `submissions`, `gradebook_entries`, `rubrics`, `academic_feedback`, `question_banks`, `assessments`, etc.) enforces `organization_id` scoping at both service and route layers.
- **Role-Based Access Control & Ownership**: Enforces separation between `institution_admin`, `educator` (assigned-section scoped), `student` (enrollment and record-owner scoped), and `system_auditor`.

---

## 2. Stage D Subsystems (ES-D01 – ES-D10)

```
+-----------------------------------------------------------------------------------+
|                        FOUNDRY EDUCATION SERVER — STAGE D                         |
+-----------------------------------------------------------------------------------+
| [ES-D01] Assignment Manager      | Coursework, publication states, extensions     |
| [ES-D02] Submission Manager      | Multi-attempt, file safety, revision histories  |
| [ES-D03] Gradebook Engine        | Draft/Published/Corrected states, revision audit|
| [ES-D04] Grading System          | Weighted categories, points, letters, what-if  |
| [ES-D05] Rubric Manager          | Criteria scoring, versioning, duplication      |
| [ES-D06] Feedback Manager        | Written feedback, revisions, private notes     |
| [ES-D07] Assessment Engine       | Question banks, timers, accommodations, scoring|
| [ES-D08] Academic Progress       | Student, section, and institution analytics    |
| [ES-D09] Ecosystem Compatibility | Portals, Student SPA, Digital Ed provenance    |
| [ES-D10] Verification & Docs     | 70 integration tests (D01–D70) + 126 regression|
+-----------------------------------------------------------------------------------+
```

---

## 3. Core Data Flows

1. **Coursework Lifecycle**: Educators author assignments in `draft` or `scheduled` state, attach rubrics and grading categories, publish to enrolled students, grant individual extensions, and archive completed work without deleting historical submissions.
2. **Submission & Review Pipeline**: Enrolled students submit text or validated file attachments within attempt limits. Filename traversal is blocked (`..`, `/`, `\`). Educators review, return, or request revisions while preserving attempt history.
3. **Grading & Audit Pipeline**: Educators record `draft` or `excused` grades, score via rubrics, and publish grades to students. Post-publication corrections require an explicit reason and append an immutable record to `grade_revisions`.
4. **Feedback Isolation**: Official `written` and `revision_request` feedback can be published to students, whereas `private_note` records are strictly isolated to educators/admins and blocked from student endpoints and publication.
5. **Assessment Execution**: Educators build assessments from question banks or inline items. When a student starts an attempt, server-side timing applies approved `assessment_accommodations` (`time_multiplier`, `extra_minutes`), strips `correctAnswer` keys from student payloads, auto-scores objective items deterministically on submit, and routes subjective items to the educator review queue until `results_published` is enabled.
