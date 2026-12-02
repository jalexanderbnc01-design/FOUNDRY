# Grading Policies Specification (ES-D04)

## 1. Policy Resolution & Versioning
Grading policies are stored in `grading_policies` and scoped by `organization_id`. Resolution checks for a section-specific active policy first (`section_id = ?`), falling back to the institution default policy (`section_id IS NULL`). Each policy carries a `version` string (e.g., `"1.0"`) preserved in calculation outputs so historical grading rules remain traceable.

---

## 2. Supported Calculation Methods
- `total_points`: Aggregates `SUM(points_earned) / SUM(points_possible)` across graded items.
- `weighted_categories`: Groups items by `grading_categories` (`weight_percent`, optional `drop_lowest`) and normalizes across populated categories.
- `percentage`: Direct percentage aggregation across graded items.
- `letter_grade`: Resolves numeric percentage against the policy's `scale_json` thresholds (`{ "A": 90, "B": 80, "C": 70, "D": 60, "F": 0 }`).
- `standards_based`: Evaluates proficiency scores against section mastery thresholds.

---

## 3. Category Management Endpoints

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/sections/:id/grading-categories` | Authenticated | Lists grading categories configured for the section. |
| `POST` | `/api/v1/sections/:id/grading-categories` | `institution_admin`, `educator` | Creates a weighted grading category (`name`, `weightPercent`, `dropLowest`). |

---

## 4. Policy Configuration Fields
- `passThreshold`: Minimum percentage required for `isPassing === true` (e.g., `70.0` or `65.0`).
- `scaleJson`: Ordered mapping of letter grades to minimum percentage cutoffs.
- `latePolicyJson`: Section/assignment penalty policy metadata.
