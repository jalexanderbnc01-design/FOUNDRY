# Grade Calculation Specification (ES-D04)

## 1. Deterministic Calculation Rules

`GradebookService.calculateCourseGrade(organizationId, studentId, sectionId)` executes deterministic calculations over `published` and `corrected` entries (excluding `draft` items from student totals and excluding `excused` items from denominators):

1. **Excused Items**: Records with `status === 'excused'` are counted in `excusedItems` and completely omitted from earned/possible denominators so they neither penalize nor inflate scores.
2. **Extra Credit**: Earned points exceeding `pointsPossible` (e.g., `105 / 100 = 105.0%`) are preserved without artificial clamping.
3. **Missing vs. Zero-Point Distinction**: A `0`-point graded entry reduces the student's earned total while contributing `pointsPossible` to the denominator; an ungraded `draft` or missing item is tracked separately and never fabricated as `0` unless explicitly recorded.
4. **Weighted Categories**:
   - Entries are grouped by `categoryId`.
   - For each category with active graded items, category percentage is computed (`earned / possible * 100`) and weighted by `weightPercent`.
   - Active weights are normalized by `totalAppliedWeight` so partially-completed terms reflect accurate current standing.
5. **Total Points / Percentage**:
   - Computed directly as `(SUM(pointsEarned) / SUM(pointsPossible)) * 100`, rounded to 2 decimal places.
6. **Letter Grade & Pass/Fail**:
   - `resolveLetterGrade(scorePercentage, scale)` sorts scale cutoffs descending and returns the highest matching letter.
   - `isPassing` is true when `scorePercentage >= policy.passThreshold`.

---

## 2. Unofficial Grade Projection Sandbox

`POST /api/v1/students/me/grades/projection` computes a read-only hypothetical score by merging `hypotheticalAssignments` with the student's existing official records in memory.
- Always returns `isUnofficial: true`.
- Never writes to `gradebook_entries`, `grade_revisions`, or any persistent table.
