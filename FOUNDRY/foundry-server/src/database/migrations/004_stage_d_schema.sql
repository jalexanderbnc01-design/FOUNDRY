-- Foundry Education Server — Migration 004: Stage D Schema
-- Assignments, Submissions, Gradebook, Policies, Rubrics, Feedback, Assessments, Question Banks

CREATE TABLE IF NOT EXISTS assignments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  term_id TEXT NOT NULL,
  educator_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  instructions TEXT,
  assignment_type TEXT NOT NULL DEFAULT 'homework',
  learning_objectives_json TEXT NOT NULL DEFAULT '[]',
  curriculum_module_id TEXT,
  grading_category_id TEXT,
  max_points REAL NOT NULL DEFAULT 100.0,
  rubric_id TEXT,
  publication_date TEXT,
  available_date TEXT,
  due_date TEXT NOT NULL,
  closing_date TEXT,
  submission_requirements_json TEXT NOT NULL DEFAULT '{}',
  accepted_file_types_json TEXT NOT NULL DEFAULT '["pdf","txt","docx","png","jpg"]',
  max_file_size_bytes INTEGER NOT NULL DEFAULT 20971520,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  late_policy_json TEXT NOT NULL DEFAULT '{"allowLate": true, "penaltyPercentPerDay": 10}',
  attachments_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft',
  source_system_id TEXT,
  external_record_id TEXT,
  provenance_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES class_sections(id) ON DELETE CASCADE,
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  FOREIGN KEY (term_id) REFERENCES academic_terms(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_assignments_org ON assignments(organization_id);
CREATE INDEX IF NOT EXISTS idx_assignments_sec ON assignments(section_id);
CREATE INDEX IF NOT EXISTS idx_assignments_status ON assignments(status);

CREATE TABLE IF NOT EXISTS assignment_extensions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  assignment_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  extended_due_date TEXT NOT NULL,
  reason TEXT,
  granted_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  UNIQUE(assignment_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_extensions_assign ON assignment_extensions(assignment_id);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  assignment_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  submission_type TEXT NOT NULL DEFAULT 'document_upload',
  submission_content TEXT,
  files_json TEXT NOT NULL DEFAULT '[]',
  submitted_at INTEGER NOT NULL,
  is_late INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'submitted',
  review_status TEXT NOT NULL DEFAULT 'pending',
  revision_history_json TEXT NOT NULL DEFAULT '[]',
  source_system_id TEXT,
  external_record_id TEXT,
  provenance_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_submissions_org ON submissions(organization_id);
CREATE INDEX IF NOT EXISTS idx_submissions_assign ON submissions(assignment_id);
CREATE INDEX IF NOT EXISTS idx_submissions_stu ON submissions(student_id);

CREATE TABLE IF NOT EXISTS grading_policies (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  section_id TEXT,
  method TEXT NOT NULL DEFAULT 'weighted_categories',
  scale_json TEXT NOT NULL DEFAULT '{"A": 90, "B": 80, "C": 70, "D": 60, "F": 0}',
  pass_threshold REAL NOT NULL DEFAULT 70.0,
  drop_lowest_count INTEGER NOT NULL DEFAULT 0,
  rounding_mode TEXT NOT NULL DEFAULT 'round_half_up',
  extra_credit_allowed INTEGER NOT NULL DEFAULT 1,
  version TEXT NOT NULL DEFAULT '1.0',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_grading_policies_org ON grading_policies(organization_id);
CREATE INDEX IF NOT EXISTS idx_grading_policies_sec ON grading_policies(section_id);

CREATE TABLE IF NOT EXISTS grading_categories (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  name TEXT NOT NULL,
  weight REAL NOT NULL DEFAULT 0.25,
  drop_lowest_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_grading_categories_sec ON grading_categories(section_id);

CREATE TABLE IF NOT EXISTS gradebook_entries (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  assignment_id TEXT,
  assessment_id TEXT,
  submission_id TEXT,
  category_id TEXT,
  points_earned REAL,
  points_possible REAL NOT NULL DEFAULT 100.0,
  percentage REAL,
  letter_grade TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  educator_id TEXT NOT NULL,
  graded_at INTEGER NOT NULL,
  published_at INTEGER,
  notes TEXT,
  source_system_id TEXT,
  external_record_id TEXT,
  provenance_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_gradebook_org ON gradebook_entries(organization_id);
CREATE INDEX IF NOT EXISTS idx_gradebook_sec ON gradebook_entries(section_id);
CREATE INDEX IF NOT EXISTS idx_gradebook_stu ON gradebook_entries(student_id);

CREATE TABLE IF NOT EXISTS grade_revisions (
  id TEXT PRIMARY KEY,
  grade_id TEXT NOT NULL,
  previous_points REAL,
  new_points REAL,
  previous_status TEXT,
  new_status TEXT,
  reason TEXT NOT NULL,
  educator_id TEXT NOT NULL,
  changed_at INTEGER NOT NULL,
  FOREIGN KEY (grade_id) REFERENCES gradebook_entries(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_grade_revisions_grade ON grade_revisions(grade_id);

CREATE TABLE IF NOT EXISTS rubrics (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  version TEXT NOT NULL DEFAULT '1.0',
  status TEXT NOT NULL DEFAULT 'draft',
  criteria_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_rubrics_org ON rubrics(organization_id);

CREATE TABLE IF NOT EXISTS rubric_evaluations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  rubric_id TEXT NOT NULL,
  rubric_version TEXT NOT NULL DEFAULT '1.0',
  submission_id TEXT NOT NULL,
  evaluator_id TEXT NOT NULL,
  criterion_scores_json TEXT NOT NULL DEFAULT '[]',
  total_score REAL NOT NULL DEFAULT 0.0,
  comments TEXT,
  evaluated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (rubric_id) REFERENCES rubrics(id) ON DELETE CASCADE,
  FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_rubric_eval_sub ON rubric_evaluations(submission_id);

CREATE TABLE IF NOT EXISTS academic_feedback (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  submission_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  educator_id TEXT NOT NULL,
  feedback_type TEXT NOT NULL DEFAULT 'written',
  content TEXT NOT NULL,
  attachments_json TEXT NOT NULL DEFAULT '[]',
  is_published INTEGER NOT NULL DEFAULT 0,
  published_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_feedback_sub ON academic_feedback(submission_id);
CREATE INDEX IF NOT EXISTS idx_feedback_stu ON academic_feedback(student_id);

CREATE TABLE IF NOT EXISTS question_banks (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_qbanks_org ON question_banks(organization_id);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  question_bank_id TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'multiple_choice',
  prompt TEXT NOT NULL,
  options_json TEXT NOT NULL DEFAULT '[]',
  correct_answer_json TEXT NOT NULL DEFAULT '{}',
  scoring_rules_json TEXT NOT NULL DEFAULT '{}',
  explanation TEXT,
  points REAL NOT NULL DEFAULT 1.0,
  difficulty TEXT NOT NULL DEFAULT 'medium',
  learning_objective_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (question_bank_id) REFERENCES question_banks(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_questions_qbank ON questions(question_bank_id);

CREATE TABLE IF NOT EXISTS assessments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  title TEXT NOT NULL,
  instructions TEXT,
  assessment_type TEXT NOT NULL DEFAULT 'quiz',
  available_date TEXT NOT NULL,
  closing_date TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  max_attempts INTEGER NOT NULL DEFAULT 1,
  questions_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft',
  result_release_policy TEXT NOT NULL DEFAULT 'immediate',
  results_published INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_assessments_sec ON assessments(section_id);

CREATE TABLE IF NOT EXISTS assessment_attempts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  assessment_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  started_at INTEGER NOT NULL,
  submitted_at INTEGER,
  time_limit_minutes INTEGER NOT NULL DEFAULT 60,
  status TEXT NOT NULL DEFAULT 'in_progress',
  responses_json TEXT NOT NULL DEFAULT '[]',
  objective_score REAL NOT NULL DEFAULT 0.0,
  subjective_score REAL NOT NULL DEFAULT 0.0,
  total_score REAL NOT NULL DEFAULT 0.0,
  requires_review INTEGER NOT NULL DEFAULT 0,
  results_published INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_attempts_assessment ON assessment_attempts(assessment_id);
CREATE INDEX IF NOT EXISTS idx_attempts_student ON assessment_attempts(student_id);

CREATE TABLE IF NOT EXISTS assessment_accommodations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  assessment_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  time_multiplier REAL NOT NULL DEFAULT 1.5,
  extra_minutes INTEGER NOT NULL DEFAULT 0,
  approved_by TEXT NOT NULL,
  approved_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  UNIQUE(assessment_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_accommodations_assess ON assessment_accommodations(assessment_id);
