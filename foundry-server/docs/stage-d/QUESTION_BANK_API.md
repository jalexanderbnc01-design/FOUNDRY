# Question Bank API Specification (ES-D07)

## 1. Overview
Provides institutional question repositories (`question_banks` and `questions`) scoped by `organization_id` for reusable authoring across quizzes, exams, and practice tests.

---

## 2. Endpoints

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/question-banks` | `institution_admin`, `educator` | Creates a subject-scoped question bank. |
| `GET` | `/api/v1/question-banks` | `institution_admin`, `educator` | Lists question banks within the caller's institution. |
| `POST` | `/api/v1/question-banks/:id/questions` | `institution_admin`, `educator` | Adds a question item (`type`, `prompt`, `options`, `correctAnswer`, `scoringRules`, `explanation`, `points`, `difficulty`). |
| `GET` | `/api/v1/question-banks/:id/questions` | `institution_admin`, `educator` | Lists questions inside the specified bank. |

---

## 3. Supported Question Types (9 Types)
1. `multiple_choice`
2. `multi_select`
3. `true_false`
4. `short_answer`
5. `essay`
6. `numeric`
7. `matching`
8. `ordering`
9. `fill_blank`

Students have zero direct access to `/api/v1/question-banks*` routes (`403 Forbidden`), ensuring answer keys and bank repositories cannot be harvested.
