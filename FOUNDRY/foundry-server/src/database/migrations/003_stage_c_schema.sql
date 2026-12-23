-- Foundry Education Server — Migration 003: Stage C Schema
-- Academic Years, Terms, Grading Periods, Programs, Courses, Prerequisites, Sections, Section Educators, Enrollments, Schedules, Curriculum

CREATE TABLE IF NOT EXISTS academic_years (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_academic_years_org ON academic_years(organization_id);

ALTER TABLE academic_terms ADD COLUMN academic_year_id TEXT;
ALTER TABLE academic_terms ADD COLUMN term_type TEXT NOT NULL DEFAULT 'semester';
ALTER TABLE academic_terms ADD COLUMN enrollment_opening_date TEXT;
ALTER TABLE academic_terms ADD COLUMN enrollment_closing_date TEXT;
ALTER TABLE academic_terms ADD COLUMN status TEXT NOT NULL DEFAULT 'upcoming';


CREATE INDEX IF NOT EXISTS idx_academic_terms_org ON academic_terms(organization_id);

CREATE TABLE IF NOT EXISTS grading_periods (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  term_id TEXT NOT NULL,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  weight REAL NOT NULL DEFAULT 1.0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (term_id) REFERENCES academic_terms(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_grading_periods_term ON grading_periods(term_id);

CREATE TABLE IF NOT EXISTS academic_programs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  department_id TEXT,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  description TEXT,
  program_type TEXT NOT NULL DEFAULT 'bachelors', -- general, high_school, associates, bachelors, graduate, certificate, technical
  required_credits REAL NOT NULL DEFAULT 120.0,
  estimated_duration TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_programs_org ON academic_programs(organization_id);

CREATE TABLE IF NOT EXISTS student_programs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  program_id TEXT NOT NULL,
  enrollment_status TEXT NOT NULL DEFAULT 'active', -- active, completed, withdrawn, suspended
  enrolled_at INTEGER NOT NULL,
  completed_at INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (program_id) REFERENCES academic_programs(id) ON DELETE CASCADE,
  UNIQUE(student_id, program_id)
);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  department_id TEXT,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  academic_level TEXT NOT NULL DEFAULT 'undergraduate',
  credit_value REAL NOT NULL DEFAULT 3.0,
  instructional_hours INTEGER NOT NULL DEFAULT 45,
  delivery_format TEXT NOT NULL DEFAULT 'in_person', -- in_person, online, hybrid, lab, studio, seminar
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
  UNIQUE(organization_id, code)
);

CREATE INDEX IF NOT EXISTS idx_courses_org ON courses(organization_id);

CREATE TABLE IF NOT EXISTS course_prerequisites (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  prerequisite_course_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  FOREIGN KEY (prerequisite_course_id) REFERENCES courses(id) ON DELETE CASCADE,
  UNIQUE(course_id, prerequisite_course_id)
);

CREATE TABLE IF NOT EXISTS class_sections (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  term_id TEXT NOT NULL,
  campus_id TEXT,
  section_code TEXT NOT NULL,
  section_name TEXT NOT NULL,
  max_enrollment INTEGER NOT NULL DEFAULT 35,
  delivery_format TEXT NOT NULL DEFAULT 'in_person',
  location TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled', -- draft, scheduled, open, full, active, completed, cancelled, archived
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  FOREIGN KEY (term_id) REFERENCES academic_terms(id) ON DELETE CASCADE,
  FOREIGN KEY (campus_id) REFERENCES campuses(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_sections_org ON class_sections(organization_id);
CREATE INDEX IF NOT EXISTS idx_sections_course ON class_sections(course_id);
CREATE INDEX IF NOT EXISTS idx_sections_term ON class_sections(term_id);

CREATE TABLE IF NOT EXISTS section_educators (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  educator_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'primary_instructor', -- primary_instructor, co_instructor, teaching_assistant, lab_instructor
  permissions_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES class_sections(id) ON DELETE CASCADE,
  FOREIGN KEY (educator_id) REFERENCES educator_profiles(id) ON DELETE CASCADE,
  UNIQUE(section_id, educator_id)
);

CREATE INDEX IF NOT EXISTS idx_section_educators_sec ON section_educators(section_id);
CREATE INDEX IF NOT EXISTS idx_section_educators_edu ON section_educators(educator_id);

CREATE TABLE IF NOT EXISTS enrollments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  term_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'enrolled', -- pending, enrolled, waitlisted, dropped, withdrawn, completed
  enrolled_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES class_sections(id) ON DELETE CASCADE,
  FOREIGN KEY (term_id) REFERENCES academic_terms(id) ON DELETE CASCADE,
  UNIQUE(student_id, section_id)
);

CREATE INDEX IF NOT EXISTS idx_enrollments_student ON enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_section ON enrollments(section_id);

CREATE TABLE IF NOT EXISTS class_schedules (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  meeting_type TEXT NOT NULL DEFAULT 'lecture', -- lecture, lab, studio, online, exam, office_hours
  start_time TEXT NOT NULL, -- e.g. "09:00"
  end_time TEXT NOT NULL,   -- e.g. "10:30"
  days_of_week TEXT NOT NULL, -- e.g. "Mon,Wed,Fri"
  location TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_schedules_section ON class_schedules(section_id);

CREATE TABLE IF NOT EXISTS curriculum_modules (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  course_id TEXT,
  section_id TEXT,
  title TEXT NOT NULL,
  description TEXT,
  version TEXT NOT NULL DEFAULT '1.0',
  status TEXT NOT NULL DEFAULT 'draft', -- draft, published
  learning_objectives_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_curriculum_course ON curriculum_modules(course_id);
