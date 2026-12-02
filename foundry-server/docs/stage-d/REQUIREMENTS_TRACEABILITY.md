# Stage D Requirements Traceability Matrix (ES-D01 – ES-D10)

| Phase | Service / Module | Route File | Schema Tables | Test Coverage |
| :--- | :--- | :--- | :--- | :--- |
| **ES-D01** Assignment Manager | `assignment.service.ts` | `assignments.ts` | `assignments`, `assignment_extensions` | `D01`–`D10`, `D60`, `D61`, `D70` |
| **ES-D02** Submission Manager | `submission.service.ts` | `submissions.ts` | `submissions` | `D11`–`D20`, `D42`, `D63`, `D70` |
| **ES-D03** Gradebook Engine | `gradebook.service.ts` | `gradebook.ts` | `gradebook_entries`, `grade_revisions` | `D21`–`D25`, `D63`, `D70` |
| **ES-D04** Grading System | `gradebook.service.ts` | `gradebook.ts` | `grading_policies`, `grading_categories` | `D26`–`D35` |
| **ES-D05** Rubric Manager | `rubric.service.ts` | `rubrics.ts` | `rubrics`, `rubric_evaluations` | `D36`–`D38` |
| **ES-D06** Feedback Manager | `feedback.service.ts` | `feedback.ts` | `academic_feedback` | `D39`–`D42` |
| **ES-D07** Assessment Engine | `assessment.service.ts` | `assessments.ts` | `question_banks`, `questions`, `assessments`, `assessment_attempts`, `assessment_accommodations` | `D43`–`D54` |
| **ES-D08** Academic Progress | `progress.service.ts` | `progress.ts` | Aggregates across Stage C & D tables | `D55`–`D57` |
| **ES-D09** Ecosystem Compatibility | All Stage D services | `system.ts`, `assignments.ts`, `gradebook.ts` | Provenance fields & handshake preservation | `D58`–`D60`, `D66` |
| **ES-D10** Verification & Docs | `tests/stage_d_integration.test.ts` | All mounted routers | `schema_migrations`, `audit_logs` | `D61`–`D70`, `test:all` (196/196) |
