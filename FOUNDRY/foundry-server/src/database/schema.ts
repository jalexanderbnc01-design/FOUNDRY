/**
 * Foundry Education Server — Relational Schema Models
 * Defines data structures and entity types for Stage A database infrastructure.
 */

export interface OrganizationRecord {
  id: string;
  name: string;
  code: string;
  domain: string;
  status: "active" | "suspended" | "maintenance";
  timezone: string;
  settingsJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface UserRecord {
  id: string;
  organizationId: string;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  displayName: string;
  avatarUrl?: string | null;
  status: "active" | "suspended" | "pending_verification";
  createdAt: number;
  updatedAt: number;
  lastLoginAt?: number | null;
}

export interface RoleRecord {
  id: string;
  name: "institution_admin" | "educator" | "student" | "system_auditor";
  description: string;
  createdAt: number;
}

export interface PermissionRecord {
  id: string;
  name: string;
  resource: string;
  action: "create" | "read" | "update" | "delete" | "manage";
  description: string;
}

export interface UserRoleRecord {
  userId: string;
  roleId: string;
  assignedAt: number;
}

export interface StudentProfileRecord {
  id: string;
  userId: string;
  organizationId: string;
  studentNumber: string;
  program: string;
  gradeLevel: string;
  enrollmentStatus: "active" | "suspended" | "graduated" | "leave_of_absence";
  cohortYear: number;
  createdAt: number;
  updatedAt: number;
}

export interface EducatorProfileRecord {
  id: string;
  userId: string;
  organizationId: string;
  employeeNumber: string;
  department: string;
  title: string;
  officeHours?: string | null;
  biography?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AdministratorProfileRecord {
  id: string;
  userId: string;
  organizationId: string;
  administrativeTitle: string;
  department: string;
  emergencyContact?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface SessionRecord {
  id: string;
  userId: string;
  organizationId: string;
  tokenHash: string;
  refreshTokenHash: string;
  ipAddress: string;
  userAgent: string;
  expiresAt: number;
  refreshExpiresAt: number;
  isRevoked: boolean;
  createdAt: number;
  lastUsedAt: number;
}

export interface AcademicTermRecord {
  id: string;
  organizationId: string;
  name: string; // e.g. "Fall 2026"
  code: string; // e.g. "FA26"
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AuditLogRecord {
  id: string;
  organizationId: string | null;
  userId: string | null;
  actorRole: string | null;
  action: string;
  resource: string;
  resourceId?: string | null;
  status: "success" | "denied" | "error";
  ipAddress: string | null;
  userAgent: string | null;
  detailsJson: string;
  timestamp: number;
}

export interface CampusRecord {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  type: "physical" | "online" | "satellite" | "research";
  address?: string | null;
  timezone: string;
  contactJson: string;
  status: "active" | "archived" | "maintenance";
  createdAt: number;
  updatedAt: number;
}

export interface DepartmentRecord {
  id: string;
  organizationId: string;
  campusId?: string | null;
  name: string;
  code: string;
  description?: string | null;
  departmentHeadId?: string | null;
  parentDepartmentId?: string | null;
  contactJson: string;
  status: "active" | "archived";
  createdAt: number;
  updatedAt: number;
}

export interface AccountInvitationRecord {
  id: string;
  organizationId: string;
  email: string;
  role: string;
  targetProfileType: "student" | "educator" | "administrator";
  tokenHash: string;
  expiresAt: number;
  isUsed: boolean;
  createdBy?: string | null;
  createdAt: number;
}

export interface InstitutionPolicyRecord {
  id: string;
  organizationId: string;
  policyType: "academic" | "ai" | "privacy";
  settingsJson: string;
  updatedBy?: string | null;
  updatedAt: number;
}

export interface AcademicYearRecord {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status: string;
  createdAt: number;
  updatedAt: number;
}

export interface AcademicProgramRecord {
  id: string;
  organizationId: string;
  departmentId?: string | null;
  name: string;
  code: string;
  description?: string | null;
  programType: string;
  requiredCredits: number;
  estimatedDuration?: string | null;
  status: string;
  createdAt: number;
  updatedAt: number;
}

export interface CourseRecord {
  id: string;
  organizationId: string;
  departmentId?: string | null;
  code: string;
  title: string;
  description?: string | null;
  academicLevel: string;
  creditValue: number;
  instructionalHours: number;
  deliveryFormat: string;
  status: string;
  createdAt: number;
  updatedAt: number;
}

export interface ClassSectionRecord {
  id: string;
  organizationId: string;
  courseId: string;
  termId: string;
  campusId?: string | null;
  sectionCode: string;
  sectionName: string;
  maxEnrollment: number;
  deliveryFormat: string;
  location?: string | null;
  status: string;
  startDate: string;
  endDate: string;
  createdAt: number;
  updatedAt: number;
}

export interface EnrollmentRecord {
  id: string;
  organizationId: string;
  studentId: string;
  sectionId: string;
  termId: string;
  status: "pending" | "enrolled" | "waitlisted" | "dropped" | "withdrawn" | "completed";
  enrolledAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface ClassScheduleRecord {
  id: string;
  organizationId: string;
  sectionId: string;
  meetingType: string;
  startTime: string;
  endTime: string;
  daysOfWeek: string;
  location?: string | null;
  status: string;
  createdAt: number;
  updatedAt: number;
}

export interface CurriculumModuleRecord {
  id: string;
  organizationId: string;
  courseId?: string | null;
  sectionId?: string | null;
  title: string;
  description?: string | null;
  version: string;
  status: "draft" | "published";
  learningObjectivesJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface AssignmentRecord {
  id: string;
  organizationId: string;
  sectionId: string;
  courseId: string;
  termId: string;
  educatorId: string;
  title: string;
  description?: string | null;
  instructions?: string | null;
  assignmentType: string;
  learningObjectivesJson: string;
  curriculumModuleId?: string | null;
  gradingCategoryId?: string | null;
  maxPoints: number;
  rubricId?: string | null;
  publicationDate?: string | null;
  availableDate?: string | null;
  dueDate: string;
  closingDate?: string | null;
  submissionRequirementsJson: string;
  acceptedFileTypesJson: string;
  maxFileSizeBytes: number;
  maxAttempts: number;
  latePolicyJson: string;
  attachmentsJson: string;
  status: "draft" | "scheduled" | "published" | "open" | "closed" | "cancelled" | "archived";
  sourceSystemId?: string | null;
  externalRecordId?: string | null;
  provenanceJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface AssignmentExtensionRecord {
  id: string;
  organizationId: string;
  assignmentId: string;
  studentId: string;
  extendedDueDate: string;
  reason?: string | null;
  grantedBy: string;
  createdAt: number;
}

export interface SubmissionRecord {
  id: string;
  organizationId: string;
  assignmentId: string;
  studentId: string;
  attemptNumber: number;
  submissionType: string;
  submissionContent?: string | null;
  filesJson: string;
  submittedAt: number;
  isLate: number;
  status: "draft" | "submitted" | "late" | "under_review" | "returned" | "resubmission_requested" | "graded" | "withdrawn";
  reviewStatus: string;
  revisionHistoryJson: string;
  sourceSystemId?: string | null;
  externalRecordId?: string | null;
  provenanceJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface GradingPolicyRecord {
  id: string;
  organizationId: string;
  sectionId?: string | null;
  method: "total_points" | "weighted_categories" | "percentage" | "letter_grade" | "pass_fail" | "standards_based";
  scaleJson: string;
  passThreshold: number;
  dropLowestCount: number;
  roundingMode: string;
  extraCreditAllowed: number;
  version: string;
  createdAt: number;
  updatedAt: number;
}

export interface GradingCategoryRecord {
  id: string;
  organizationId: string;
  sectionId: string;
  name: string;
  weight: number;
  dropLowestCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface GradebookEntryRecord {
  id: string;
  organizationId: string;
  studentId: string;
  sectionId: string;
  assignmentId?: string | null;
  assessmentId?: string | null;
  submissionId?: string | null;
  categoryId?: string | null;
  pointsEarned?: number | null;
  pointsPossible: number;
  percentage?: number | null;
  letterGrade?: string | null;
  status: "not_graded" | "draft" | "under_review" | "published" | "corrected" | "excused" | "incomplete";
  educatorId: string;
  gradedAt: number;
  publishedAt?: number | null;
  notes?: string | null;
  sourceSystemId?: string | null;
  externalRecordId?: string | null;
  provenanceJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface GradeRevisionRecord {
  id: string;
  gradeId: string;
  previousPoints?: number | null;
  newPoints?: number | null;
  previousStatus?: string | null;
  newStatus?: string | null;
  reason: string;
  educatorId: string;
  changedAt: number;
}

export interface RubricRecord {
  id: string;
  organizationId: string;
  name: string;
  description?: string | null;
  version: string;
  status: "draft" | "published" | "archived";
  criteriaJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface RubricEvaluationRecord {
  id: string;
  organizationId: string;
  rubricId: string;
  rubricVersion: string;
  submissionId: string;
  evaluatorId: string;
  criterionScoresJson: string;
  totalScore: number;
  comments?: string | null;
  evaluatedAt: number;
}

export interface AcademicFeedbackRecord {
  id: string;
  organizationId: string;
  submissionId: string;
  studentId: string;
  educatorId: string;
  feedbackType: "written" | "criterion" | "revision_request" | "private_note";
  content: string;
  attachmentsJson: string;
  isPublished: number;
  publishedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface QuestionBankRecord {
  id: string;
  organizationId: string;
  name: string;
  subject: string;
  description?: string | null;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface QuestionRecord {
  id: string;
  organizationId: string;
  questionBankId: string;
  type: string;
  prompt: string;
  optionsJson: string;
  correctAnswerJson: string;
  scoringRulesJson: string;
  explanation?: string | null;
  points: number;
  difficulty: string;
  learningObjectiveId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AssessmentRecord {
  id: string;
  organizationId: string;
  sectionId: string;
  title: string;
  instructions?: string | null;
  assessmentType: "quiz" | "exam" | "practice";
  availableDate: string;
  closingDate: string;
  durationMinutes: number;
  maxAttempts: number;
  questionsJson: string;
  status: "draft" | "published" | "archived";
  resultReleasePolicy: "immediate" | "after_closing" | "manual";
  resultsPublished: number;
  createdAt: number;
  updatedAt: number;
}

export interface AssessmentAttemptRecord {
  id: string;
  organizationId: string;
  assessmentId: string;
  studentId: string;
  attemptNumber: number;
  startedAt: number;
  submittedAt?: number | null;
  timeLimitMinutes: number;
  status: "in_progress" | "submitted" | "timed_out" | "graded";
  responsesJson: string;
  objectiveScore: number;
  subjectiveScore: number;
  totalScore: number;
  requiresReview: number;
  resultsPublished: number;
  createdAt: number;
  updatedAt: number;
}

export interface AssessmentAccommodationRecord {
  id: string;
  organizationId: string;
  assessmentId: string;
  studentId: string;
  timeMultiplier: number;
  extraMinutes: number;
  approvedBy: string;
  approvedAt: number;
}

// Stage E Interfaces
export interface AttendanceRecord {
  id: string;
  organizationId: string;
  sectionId: string;
  studentId: string;
  scheduleId?: string | null;
  attendanceDate: string;
  status: string;
  recordedTime: number;
  recordedBy: string;
  notes?: string | null;
  isPublished: number;
  sourceSystemId?: string | null;
  externalRecordId?: string | null;
  provenanceJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface AttendanceRevisionRecord {
  id: string;
  organizationId: string;
  attendanceId: string;
  previousStatus: string;
  newStatus: string;
  reason: string;
  changedBy: string;
  changedAt: number;
}

export interface LearningResourceRecord {
  id: string;
  organizationId: string;
  courseId?: string | null;
  sectionId?: string | null;
  curriculumModuleId?: string | null;
  title: string;
  description?: string | null;
  resourceType: string;
  authorName?: string | null;
  educatorId: string;
  storageKey?: string | null;
  externalUrl?: string | null;
  fileName?: string | null;
  fileSizeBytes: number;
  mimeType?: string | null;
  sourceAttribution?: string | null;
  licenseInfo?: string | null;
  status: "draft" | "published" | "archived";
  availableFrom?: string | null;
  availableUntil?: string | null;
  version: number;
  sourceSystemId?: string | null;
  externalRecordId?: string | null;
  provenanceJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface MediaResourceRecord {
  id: string;
  organizationId: string;
  sectionId?: string | null;
  educatorId: string;
  title: string;
  description?: string | null;
  durationSeconds: number;
  mediaType: string;
  storageLocation?: string | null;
  externalProvider?: string | null;
  externalUrl?: string | null;
  thumbnailRef?: string | null;
  sourceAttribution?: string | null;
  licenseInfo?: string | null;
  status: "draft" | "published" | "archived";
  accessRestrictionsJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface AnnouncementRecord {
  id: string;
  organizationId: string;
  authorId: string;
  scopeType: "institution" | "campus" | "department" | "program" | "section" | "individual";
  scopeId?: string | null;
  title: string;
  message: string;
  attachmentsJson: string;
  priority: "low" | "normal" | "high" | "urgent";
  publicationDate?: string | null;
  expirationDate?: string | null;
  status: "draft" | "scheduled" | "published" | "expired" | "archived";
  requiresAcknowledgment: number;
  revisionHistoryJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface CalendarEventRecord {
  id: string;
  organizationId: string;
  eventSource: string;
  eventType: string;
  sectionId?: string | null;
  title: string;
  description?: string | null;
  startTime: string;
  endTime: string;
  timezone: string;
  recurrenceRule?: string | null;
  location?: string | null;
  audienceScope: string;
  audienceId?: string | null;
  sourceRecordType?: string | null;
  sourceRecordId?: string | null;
  status: "active" | "cancelled";
  externalProvider?: string | null;
  externalEventId?: string | null;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface ConversationRecord {
  id: string;
  organizationId: string;
  subject: string;
  conversationType: string;
  sectionId?: string | null;
  createdBy: string;
  status: "active" | "archived" | "locked";
  retentionDays: number;
  lastMessageAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface MessageRecord {
  id: string;
  organizationId: string;
  conversationId: string;
  senderId: string;
  body: string;
  replyToMessageId?: string | null;
  deliveryStatus: string;
  isReported: number;
  reportReason?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface DiscussionTopicRecord {
  id: string;
  organizationId: string;
  boardId?: string | null;
  sectionId: string;
  authorId: string;
  title: string;
  body: string;
  attachmentsJson: string;
  isPinned: number;
  status: "draft" | "published" | "open" | "locked" | "archived";
  availableFrom?: string | null;
  availableUntil?: string | null;
  gradingEnabled: number;
  maxPoints?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NotificationRecord {
  id: string;
  organizationId: string;
  recipientId: string;
  category: string;
  eventType: string;
  title: string;
  description: string;
  sourceType?: string | null;
  sourceId?: string | null;
  priority: string;
  actionUrl?: string | null;
  dedupeKey?: string | null;
  deliveryStatus: string;
  readAt?: number | null;
  expiresAt?: number | null;
  createdAt: number;
}

export interface StudentServiceRecord {
  id: string;
  organizationId: string;
  department: string;
  name: string;
  serviceType: string;
  description?: string | null;
  availabilityJson: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  appointmentRequired: number;
  externalWebsite?: string | null;
  externalProvider?: string | null;
  status: "active" | "inactive";
  createdAt: number;
  updatedAt: number;
}

export interface AppointmentRecord {
  id: string;
  organizationId: string;
  serviceId: string;
  studentId: string;
  providerId: string;
  scheduledStart: string;
  scheduledEnd: string;
  durationMinutes: number;
  location?: string | null;
  status: "requested" | "confirmed" | "rescheduled" | "completed" | "cancelled";
  studentNotes?: string | null;
  providerNotesPrivate?: string | null;
  isSensitive: number;
  cancellationReason?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface SynchronizationEventRecord {
  seq: number;
  id: string;
  organizationId: string;
  entityType: string;
  entityId: string;
  action: "upsert" | "delete" | "archive" | "revoke";
  version: number;
  payloadJson: string;
  sourceSystem: string;
  sourceRecordId?: string | null;
  accessScope: string;
  scopeId?: string | null;
  recordedAt: number;
}




