# Foundry Education Server — Stage D Security Review

## 1. Authentication, RBAC & Tenant Isolation
- Every Stage D route requires `requireAuth` (JWT verification against active secret/rotation key).
- Role guards (`requireRole`) block students from educator/admin mutations (e.g., creating assignments, accessing question banks, recording or correcting grades, viewing full section gradebooks).
- Every database query filters on `organization_id = req.user.organizationId`, verified by cross-tenant test scenarios (`D10`, `D57`).

---

## 2. Educator Section Boundary Enforcement
- `SectionService.isEducatorAssigned(orgId, sectionId, userId)` verifies active assignment via `section_educators` + `educator_profiles` before allowing educators to access section gradebooks (`GET /sections/:id/gradebook`) or assignment submissions (`GET /assignments/:id/submissions`).

---

## 3. Student Data Isolation & Confidentiality
- **Draft Suppression**: Draft assignments (`D05`) and draft grades (`D23`) are excluded from student responses.
- **Submission Ownership**: Students cannot read or modify another student's submission (`D18`, `D41`).
- **Private Note Isolation**: `private_note` feedback cannot be published and is excluded from all student feedback queries (`D40`).
- **Answer Key Stripping**: `AssessmentService.stripAnswerKeys` removes `correctAnswer` and `scoringRules` from assessment payloads returned to students (`D47`).
- **Unpublished Assessment Results**: Attempt scores remain hidden from students when `results_published === 0` (`D54`).

---

## 4. Input & File Safety Controls
- **Path Traversal Defense**: `SubmissionService.submitAssignment` rejects filenames containing `..`, `/`, `\`, or diverging from `path.basename(name)` (`D17`).
- **File Constraints**: Enforces `maxFileSizeBytes` and `acceptedFileTypes` (`D16`).
- **Date Validation**: Assignment creation rejects `dueDate < availableDate` (`D07`).
- **Audit Trail**: Assignment mutations, submissions, and post-publication grade corrections emit immutable records in `audit_logs` and `grade_revisions` (`D25`, `D63`).
