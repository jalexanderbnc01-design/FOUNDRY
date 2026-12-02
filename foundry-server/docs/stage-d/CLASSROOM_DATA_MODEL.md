# Foundry Education Server — Classroom Data Model (Stage D)

## 1. Schema Overview (`004_stage_d_schema.sql`)

All Stage D entities enforce `organization_id` tenant boundaries and integrate with Stage A–C tables (`organizations`, `users`, `student_profiles`, `courses`, `class_sections`, `academic_terms`, `curriculum_modules`, `enrollments`).

| Table | Primary Key | Key Relationships | Purpose |
| :--- | :--- | :--- | :--- |
| `assignments` | `id` | `organization_id`, `section_id`, `course_id`, `term_id`, `rubric_id`, `grading_category_id` | Authoritative coursework definitions & publication state |
| `assignment_extensions` | `id` | `assignment_id`, `student_id`, `granted_by` | Per-student authorized extended due dates |
| `submissions` | `id` | `assignment_id`, `student_id`, `organization_id` | Student coursework attempts, attachments, review state |
| `grading_policies` | `id` | `organization_id`, `section_id` | Grading method (`weighted_categories`, `total_points`, `percentage`, `letter_grade`, `standards_based`), pass threshold, scale JSON |
| `grading_categories` | `id` | `policy_id`, `section_id` | Weighted category definitions (`weight_percent`, `drop_lowest`) |
| `gradebook_entries` | `id` | `student_id`, `section_id`, `assignment_id`, `assessment_id`, `submission_id` | Official grades (`draft`, `published`, `corrected`, `excused`) |
| `grade_revisions` | `id` | `grade_id`, `organization_id`, `modified_by` | Immutable audit log of grade changes with `previous_*`, `new_*`, and `reason` |
| `rubrics` | `id` | `organization_id`, `created_by` | Reusable multi-criteria rubrics with `version` |
| `rubric_evaluations` | `id` | `rubric_id`, `submission_id`, `student_id` | Criteria-level scores linked to `rubric_version` |
| `academic_feedback` | `id` | `submission_id`, `student_id`, `educator_id` | `written`, `revision_request`, or isolated `private_note` records |
| `question_banks` | `id` | `organization_id`, `created_by` | Reusable institutional question repositories |
| `questions` | `id` | `question_bank_id`, `organization_id` | Structured items across 9 supported question types |
| `assessments` | `id` | `section_id`, `organization_id` | Quizzes, exams, and practice tests with `results_published` policy |
| `assessment_attempts` | `id` | `assessment_id`, `student_id` | Timed student attempts, responses, objective/subjective/total scores |
| `assessment_accommodations` | `id` | `assessment_id`, `student_id` | Student-specific `time_multiplier`, `extra_minutes`, `max_attempts_override` |

---

## 2. Provenance & Interoperability Columns
Tables `assignments`, `submissions`, and `gradebook_entries` include optional provenance metadata (`source_system_id`, `external_record_id`, `provenance_json`) to trace records imported from external Digital Education systems without collapsing Foundry's authoritative state.
