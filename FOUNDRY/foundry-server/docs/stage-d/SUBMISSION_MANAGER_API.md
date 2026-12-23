# Submission Manager API Specification (ES-D02)

## 1. Overview
Manages student assignment submissions, multi-attempt sequencing, file safety validations, late status evaluation, and educator review/revision workflows.

---

## 2. Endpoints

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/students/me/submissions` | `student` | Lists all submissions owned by the authenticated student. |
| `POST` | `/api/v1/assignments/:id/submissions` | `student` | Creates a new submission attempt after validating enrollment, attempt limits, and file constraints. |
| `GET` | `/api/v1/assignments/:id/submissions` | `institution_admin`, `educator` | Lists submissions for an assignment. Educators must be assigned to the section (`403` otherwise). |
| `GET` | `/api/v1/submissions/:id` | Authenticated | Retrieves submission detail. Students may only access their own submissions (`403` otherwise). |
| `PATCH` | `/api/v1/submissions/:id` | `student` | Updates a student's own `draft` or `resubmission_requested` submission, appending to `revisionHistoryJson`. |
| `POST` | `/api/v1/submissions/:id/return` | `institution_admin`, `educator` | Marks submission as `returned` after review. |
| `POST` | `/api/v1/submissions/:id/request-revision` | `institution_admin`, `educator` | Transitions submission to `resubmission_requested` while preserving history. |
| `GET` | `/api/v1/submissions/:id/attempts` | Authenticated | Lists all attempts by the student for the parent assignment. |

---

## 3. Validation & Security Controls
1. **Enrollment Check**: Student must hold an active `enrolled` record in the assignment's `section_id`.
2. **Attempt Limits**: Enforces `attemptNumber <= assignment.maxAttempts`.
3. **File Safety**:
   - Rejects filenames containing `..`, `/`, `\`, or non-matching `path.basename(name)` to block path traversal.
   - Enforces `assignment.maxFileSizeBytes` per file.
   - Validates file extensions against `assignment.acceptedFileTypesJson`.
4. **Late Evaluation**: Compares submission timestamp against `extension.extendedDueDate || assignment.dueDate` to automatically flag `isLate = 1` and `status = 'late'`.
5. **Audit Logging**: Logs `submission.create` events in `audit_logs`.
