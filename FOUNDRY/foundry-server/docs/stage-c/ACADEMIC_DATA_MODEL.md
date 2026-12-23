# Foundry Education Server — Academic Data Model (Stage C)

## Relational Entity Schema

### 1. `academic_years`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | TEXT | PRIMARY KEY | Unique year identifier (`ay_...`) |
| `organization_id` | TEXT | NOT NULL, FK -> organizations | Owning institution |
| `name` | TEXT | NOT NULL | Academic year display title |
| `code` | TEXT | NOT NULL | Academic year code (e.g., `AY26-27`) |
| `start_date` | TEXT | NOT NULL | ISO format (YYYY-MM-DD) |
| `end_date` | TEXT | NOT NULL | ISO format (YYYY-MM-DD) |
| `is_current` | INTEGER | DEFAULT 0 | Active calendar indicator |
| `status` | TEXT | DEFAULT 'active' | Lifecycle status (`active`, `completed`, `archived`) |
| `created_at` | INTEGER | NOT NULL | Epoch timestamp (ms) |
| `updated_at` | INTEGER | NOT NULL | Epoch timestamp (ms) |

### 2. `academic_terms`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | TEXT | PRIMARY KEY | Term identifier (`term_...`) |
| `organization_id` | TEXT | NOT NULL, FK -> organizations | Owning institution |
| `academic_year_id` | TEXT | FK -> academic_years | Parent academic year |
| `name` | TEXT | NOT NULL | Term display name (e.g., `Fall 2026`) |
| `code` | TEXT | NOT NULL | Term code (e.g., `FA26`) |
| `term_type` | TEXT | DEFAULT 'semester' | `semester`, `trimester`, `quarter`, `summer`, `flexible` |
| `start_date` | TEXT | NOT NULL | Term start date |
| `end_date` | TEXT | NOT NULL | Term end date |
| `enrollment_opening_date` | TEXT | NULLABLE | Registration open date |
| `enrollment_closing_date` | TEXT | NULLABLE | Registration close date |
| `status` | TEXT | DEFAULT 'upcoming' | `draft`, `upcoming`, `active`, `completed`, `archived` |
| `is_current` | INTEGER | DEFAULT 0 | Active term flag |
| `created_at` | INTEGER | NOT NULL | Epoch timestamp (ms) |
| `updated_at` | INTEGER | NOT NULL | Epoch timestamp (ms) |

### 3. `grading_periods`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | TEXT | PRIMARY KEY | Grading period identifier |
| `organization_id` | TEXT | NOT NULL, FK -> organizations | Owning institution |
| `term_id` | TEXT | NOT NULL, FK -> academic_terms | Parent term |
| `name` | TEXT | NOT NULL | Name (e.g., `Midterm`, `Final`) |
| `start_date` | TEXT | NOT NULL | Period start |
| `end_date` | TEXT | NOT NULL | Period end |
| `weight` | REAL | DEFAULT 1.0 | Weighted score factor |
| `created_at` | INTEGER | NOT NULL | Creation timestamp |
| `updated_at` | INTEGER | NOT NULL | Update timestamp |

### 4. `academic_programs`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | TEXT | PRIMARY KEY | Program ID (`prog_...`) |
| `organization_id` | TEXT | NOT NULL, FK -> organizations | Owning institution |
| `department_id` | TEXT | FK -> departments | Administering department |
| `name` | TEXT | NOT NULL | Program title |
| `code` | TEXT | NOT NULL | Program code (e.g., `BS-CS`) |
| `description` | TEXT | NULLABLE | Detailed description |
| `program_type` | TEXT | DEFAULT 'bachelors' | Degree or credential type |
| `required_credits`| REAL | DEFAULT 120.0 | Required degree credits |
| `estimated_duration`| TEXT | NULLABLE | Estimated completion duration |
| `status` | TEXT | DEFAULT 'active' | `active`, `archived` |

### 5. `courses`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | TEXT | PRIMARY KEY | Course ID (`crs_...`) |
| `organization_id` | TEXT | NOT NULL, FK -> organizations | Owning institution |
| `department_id` | TEXT | FK -> departments | Department offering course |
| `code` | TEXT | NOT NULL, UNIQUE(org, code) | Catalog code (e.g., `CS-101`) |
| `title` | TEXT | NOT NULL | Course title |
| `description` | TEXT | NULLABLE | Course syllabus summary |
| `academic_level` | TEXT | DEFAULT 'undergraduate' | Academic level |
| `credit_value` | REAL | DEFAULT 3.0 | Credits granted |
| `instructional_hours` | INTEGER | DEFAULT 45 | Contact hours |
| `delivery_format` | TEXT | DEFAULT 'in_person' | Format (`in_person`, `online`, etc.) |
| `status` | TEXT | DEFAULT 'active' | Catalog status |

### 6. `class_sections`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | TEXT | PRIMARY KEY | Section ID (`sec_...`) |
| `organization_id` | TEXT | NOT NULL, FK -> organizations | Owning institution |
| `course_id` | TEXT | NOT NULL, FK -> courses | Catalog course |
| `term_id` | TEXT | NOT NULL, FK -> academic_terms | Academic term |
| `campus_id` | TEXT | FK -> campuses | Campus location |
| `section_code` | TEXT | NOT NULL | Code (e.g., `CS101-A`) |
| `section_name` | TEXT | NOT NULL | Section name |
| `max_enrollment` | INTEGER | DEFAULT 35 | Max seat capacity |
| `delivery_format`| TEXT | DEFAULT 'in_person' | Section format |
| `location` | TEXT | NULLABLE | Assigned room/hall |
| `status` | TEXT | DEFAULT 'scheduled' | Section status |
| `start_date` | TEXT | NOT NULL | Section start date |
| `end_date` | TEXT | NOT NULL | Section end date |

### 7. `section_educators`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | TEXT | PRIMARY KEY | Assignment ID |
| `organization_id` | TEXT | NOT NULL, FK -> organizations | Owning institution |
| `section_id` | TEXT | NOT NULL, FK -> class_sections | Target class section |
| `educator_id` | TEXT | NOT NULL, FK -> educator_profiles | Assigned educator profile |
| `role` | TEXT | DEFAULT 'primary_instructor' | Teaching role |
| `permissions_json`| TEXT | DEFAULT '{}' | Scoped role permissions |

### 8. `enrollments`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | TEXT | PRIMARY KEY | Enrollment ID (`enr_...`) |
| `organization_id` | TEXT | NOT NULL, FK -> organizations | Owning institution |
| `student_id` | TEXT | NOT NULL, FK -> student_profiles | Enrolled student profile |
| `section_id` | TEXT | NOT NULL, FK -> class_sections | Enrolled section |
| `term_id` | TEXT | NOT NULL, FK -> academic_terms | Term |
| `status` | TEXT | DEFAULT 'enrolled' | `enrolled`, `waitlisted`, `dropped`, `withdrawn`, `completed` |
| `enrolled_at` | INTEGER | NOT NULL | Timestamp |

### 9. `class_schedules`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | TEXT | PRIMARY KEY | Schedule ID (`sch_...`) |
| `organization_id` | TEXT | NOT NULL, FK -> organizations | Owning institution |
| `section_id` | TEXT | NOT NULL, FK -> class_sections | Class section |
| `meeting_type` | TEXT | DEFAULT 'lecture' | `lecture`, `lab`, `studio`, `exam` |
| `start_time` | TEXT | NOT NULL | Start time (`HH:mm`) |
| `end_time` | TEXT | NOT NULL | End time (`HH:mm`) |
| `days_of_week` | TEXT | NOT NULL | Recurring days (`Mon,Wed,Fri`) |
| `location` | TEXT | NULLABLE | Assigned room |
| `status` | TEXT | DEFAULT 'active' | Schedule status |

### 10. `curriculum_modules`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | TEXT | PRIMARY KEY | Module ID (`mod_...`) |
| `organization_id` | TEXT | NOT NULL, FK -> organizations | Owning institution |
| `course_id` | TEXT | FK -> courses | Associated course |
| `section_id` | TEXT | FK -> class_sections | Optional section override |
| `title` | TEXT | NOT NULL | Module title |
| `description` | TEXT | NULLABLE | Summary |
| `version` | TEXT | DEFAULT '1.0' | Curriculum revision version |
| `status` | TEXT | DEFAULT 'draft' | `draft`, `published` |
| `learning_objectives_json` | TEXT | DEFAULT '[]' | List of competency objectives |
