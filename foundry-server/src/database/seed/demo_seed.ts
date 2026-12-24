/**
 * Foundry Education Server — Demonstration Seed (Stage B)
 * Seeds comprehensive synthetic multi-tenant university ecosystems:
 * SYNTHETIC DATA ONLY: every institution, person, email address, portal URL and identifier in
 * this file is invented for demonstration and testing. None corresponds to a real institution,
 * staff member or student.
 * - Primary Institution: Synthetic Demo University (SUT) / Foundry Academy
 * - Secondary Test Institution: Synthetic Demo Institute (NIS) for isolation testing
 * - Campuses, Departments, Administrators, Educators, Students, and Default Policies
 */
import { db } from "../index.js";
import { hashPassword } from "../../security/passwords.js";

export async function seedDemoData(): Promise<void> {
  await db.initialize();

  // Check if primary institution already seeded
  const existingOrg = await db.queryOne<{ id: string }>(
    "SELECT id FROM organizations WHERE code = 'SUT';"
  );
  if (existingOrg) {
    console.log("[DemoSeed] Database already seeded with organization SUT. Skipping.");
    return;
  }

  console.log("[DemoSeed] Seeding Stage B demonstration ecosystem...");

  const now = Date.now();
  const orgId = "org_sut_01";
  const nisOrgId = "org_nis_01";

  await db.transaction(async () => {
    // 1. Roles
    const roles = [
      { id: "role_admin", name: "institution_admin", description: "Institution Administrator with full governance" },
      { id: "role_educator", name: "educator", description: "Faculty educator with grading, course, and assignment authority" },
      { id: "role_student", name: "student", description: "Enrolled student with read access and submission authority" },
      { id: "role_auditor", name: "system_auditor", description: "Read-only auditor for compliance and logs" },
    ];

    for (const r of roles) {
      await db.execute(
        "INSERT OR IGNORE INTO roles (id, name, description, created_at) VALUES (?, ?, ?, ?);",
        [r.id, r.name, r.description, now]
      );
    }

    // 2. Permissions
    const permissions = [
      { id: "perm_org_manage", name: "institution:manage", resource: "institution", action: "manage", description: "Configure institution settings and branding" },
      { id: "perm_org_read", name: "institution:read", resource: "institution", action: "read", description: "Read institution details" },
      { id: "perm_user_manage", name: "users:manage", resource: "users", action: "manage", description: "Create and manage user accounts" },
      { id: "perm_user_read", name: "users:read", resource: "users", action: "read", description: "Read basic user profile information" },
      { id: "perm_grades_manage", name: "academic:grades:manage", resource: "grades", action: "manage", description: "Record, modify, and publish official grades" },
      { id: "perm_grades_read", name: "academic:grades:read", resource: "grades", action: "read", description: "View official academic grades" },
      { id: "perm_assign_manage", name: "academic:assignments:manage", resource: "assignments", action: "manage", description: "Create, schedule, and grade course assignments" },
      { id: "perm_assign_read", name: "academic:assignments:read", resource: "assignments", action: "read", description: "View assignment descriptions and deadlines" },
      { id: "perm_assign_submit", name: "academic:assignments:submit", resource: "assignments", action: "create", description: "Submit assignment work" },
      { id: "perm_attend_manage", name: "academic:attendance:manage", resource: "attendance", action: "manage", description: "Record and verify student attendance" },
      { id: "perm_attend_read", name: "academic:attendance:read", resource: "attendance", action: "read", description: "View personal attendance status" },
      { id: "perm_courses_manage", name: "academic:courses:manage", resource: "courses", action: "manage", description: "Create and configure course sections" },
      { id: "perm_courses_read", name: "academic:courses:read", resource: "courses", action: "read", description: "View course catalog and enrolled sections" },
      { id: "perm_audit_read", name: "audit:read", resource: "audit", action: "read", description: "Inspect authoritative system audit logs" },
    ];

    for (const p of permissions) {
      await db.execute(
        "INSERT OR IGNORE INTO permissions (id, name, resource, action, description) VALUES (?, ?, ?, ?, ?);",
        [p.id, p.name, p.resource, p.action, p.description]
      );
    }

    // Role-Permissions mapping
    const roleMappings: Record<string, string[]> = {
      role_admin: [
        "perm_org_manage", "perm_org_read", "perm_user_manage", "perm_user_read",
        "perm_grades_manage", "perm_grades_read", "perm_assign_manage", "perm_assign_read",
        "perm_attend_manage", "perm_attend_read", "perm_courses_manage", "perm_courses_read", "perm_audit_read"
      ],
      role_educator: [
        "perm_org_read", "perm_user_read", "perm_grades_manage", "perm_grades_read",
        "perm_assign_manage", "perm_assign_read", "perm_attend_manage", "perm_attend_read",
        "perm_courses_manage", "perm_courses_read"
      ],
      role_student: [
        "perm_org_read", "perm_grades_read", "perm_assign_read", "perm_assign_submit",
        "perm_attend_read", "perm_courses_read"
      ],
      role_auditor: [
        "perm_org_read", "perm_audit_read"
      ],
    };

    for (const [roleId, permIds] of Object.entries(roleMappings)) {
      for (const pId of permIds) {
        await db.execute(
          "INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?);",
          [roleId, pId]
        );
      }
    }

    // 3. Primary Organization: Synthetic Demo University (SUT / Foundry Academy)
    const orgSettings = JSON.stringify({
      portalUrl: "https://example.test",
      supportEmail: "support@example.test",
      country: "USA",
      address: "100 Innovation Way, Cambridge, MA",
      type: "university",
      features: {
        attendanceVerification: true,
        anonymousFeedback: false,
        gradebookPublishing: true,
      },
    });

    await db.execute(
      `INSERT INTO organizations (
        id, name, code, domain, status, timezone, settings_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        orgId,
        "Synthetic Demo University",
        "SUT",
        "example.test",
        "active",
        "America/New_York",
        orgSettings,
        now,
        now,
      ]
    );

    // Secondary Test Institution: Synthetic Demo Institute (NIS)
    const nisSettings = JSON.stringify({
      portalUrl: "https://example.test",
      supportEmail: "support@example.test",
      country: "USA",
      address: "500 Research Blvd, Austin, TX",
      type: "research_institution",
    });

    await db.execute(
      `INSERT INTO organizations (
        id, name, code, domain, status, timezone, settings_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        nisOrgId,
        "Synthetic Demo Institute",
        "NIS",
        "example.test",
        "active",
        "America/Chicago",
        nisSettings,
        now,
        now,
      ]
    );

    // 4. Campuses for SUT
    await db.execute(
      `INSERT INTO campuses (id, organization_id, name, code, type, address, timezone, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      ["camp_sut_main", orgId, "Main Cambridge Campus", "CAMP-MAIN", "physical", "100 Innovation Way, Cambridge, MA", "America/New_York", "active", now, now]
    );
    await db.execute(
      `INSERT INTO campuses (id, organization_id, name, code, type, address, timezone, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      ["camp_sut_tech", orgId, "Silicon Valley Tech Center", "CAMP-TECH", "satellite", "400 Silicon Pkwy, San Jose, CA", "America/Los_Angeles", "active", now, now]
    );

    // 5. Departments for SUT
    const depts = [
      { id: "dept_cs", name: "Computer Science & Robotics", code: "CS", desc: "Software, AI, and robotics engineering" },
      { id: "dept_math", name: "Mathematics & Machine Learning", code: "MATH", desc: "Applied math and probabilistic models" },
      { id: "dept_eng", name: "Electrical Engineering", code: "ENG", desc: "Hardware and embedded systems" },
      { id: "dept_arts", name: "Interactive Media & Design", code: "ARTS", desc: "UX, 3D spatial design, and interfaces" },
    ];

    for (const d of depts) {
      await db.execute(
        `INSERT INTO departments (id, organization_id, campus_id, name, code, description, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
        [d.id, orgId, "camp_sut_main", d.name, d.code, d.desc, now, now]
      );
    }

    // 6. Academic Terms
    await db.execute(
      `INSERT INTO academic_terms (
        id, organization_id, name, code, start_date, end_date, is_current, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      ["term_fa26", orgId, "Fall 2026", "FA26", "2026-08-25", "2026-12-18", 1, now, now]
    );

    // 7. Administrator: Dr. Eleanor Vance
    const adminPasswordHash = await hashPassword("AdminPassword123!");
    const adminUserId = "usr_admin_01";
    await db.execute(
      `INSERT INTO users (
        id, organization_id, email, password_hash, first_name, last_name, display_name, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [adminUserId, orgId, "admin@example.test", adminPasswordHash, "Eleanor", "Vance", "Dr. Eleanor Vance", "active", now, now]
    );
    await db.execute("INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?);", [adminUserId, "role_admin", now]);
    await db.execute(
      `INSERT INTO administrator_profiles (id, user_id, organization_id, administrative_title, department, emergency_contact, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      ["prof_admin_01", adminUserId, orgId, "Vice Provost of Academic Computing", "Computer Science & Robotics", "+1-555-0199", now, now]
    );

    // 8. Educators (6 for SUT)
    const educatorPasswordHash = await hashPassword("EducatorPassword123!");
    const educators = [
      { userId: "usr_edu_01", email: "prof.chen@example.test", firstName: "Marcus", lastName: "Chen", displayName: "Prof. Marcus Chen", profileId: "prof_edu_01", empNo: "FAC-8801", dept: "Computer Science & Robotics", title: "Associate Professor" },
      { userId: "usr_edu_02", email: "prof.patel@example.test", firstName: "Ananya", lastName: "Patel", displayName: "Dr. Ananya Patel", profileId: "prof_edu_02", empNo: "FAC-8802", dept: "Mathematics & Machine Learning", title: "Chair of Mathematics" },
      { userId: "usr_edu_03", email: "prof.smith@example.test", firstName: "Arthur", lastName: "Smith", displayName: "Dr. Arthur Smith", profileId: "prof_edu_03", empNo: "FAC-8803", dept: "Electrical Engineering", title: "Professor of Hardware" },
      { userId: "usr_edu_04", email: "prof.johnson@example.test", firstName: "Sarah", lastName: "Johnson", displayName: "Prof. Sarah Johnson", profileId: "prof_edu_04", empNo: "FAC-8804", dept: "Interactive Media & Design", title: "Assistant Professor" },
      { userId: "usr_edu_05", email: "prof.garcia@example.test", firstName: "Mateo", lastName: "Garcia", displayName: "Dr. Mateo Garcia", profileId: "prof_edu_05", empNo: "FAC-8805", dept: "Computer Science & Robotics", title: "Lecturer" },
      { userId: "usr_edu_06", email: "prof.wong@example.test", firstName: "Linda", lastName: "Wong", displayName: "Dr. Linda Wong", profileId: "prof_edu_06", empNo: "FAC-8806", dept: "Mathematics & Machine Learning", title: "Senior Lecturer" },
    ];

    for (const edu of educators) {
      await db.execute(
        `INSERT INTO users (id, organization_id, email, password_hash, first_name, last_name, display_name, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
        [edu.userId, orgId, edu.email, educatorPasswordHash, edu.firstName, edu.lastName, edu.displayName, now, now]
      );
      await db.execute("INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?);", [edu.userId, "role_educator", now]);
      await db.execute(
        `INSERT INTO educator_profiles (id, user_id, organization_id, employee_number, department, title, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [edu.profileId, edu.userId, orgId, edu.empNo, edu.dept, edu.title, now, now]
      );
    }

    // 9. Students (30 for SUT)
    const studentPasswordHash = await hashPassword("StudentPassword123!");
    const programs = ["Software Engineering", "Data Science & AI", "Computer Science", "Electrical Engineering", "Interactive Media & Design"];
    const levels = ["Freshman", "Sophomore", "Junior", "Senior"];

    for (let i = 1; i <= 30; i++) {
      const idNum = String(i).padStart(3, "0");
      const userId = `usr_stu_${idNum}`;
      const profileId = `prof_stu_${idNum}`;
      const email = i === 1 ? "student.alex@example.test" : `student.${i}@example.test`;
      const firstNames = ["Alex", "Jordan", "Taylor", "Morgan", "Casey", "Sam", "Jamie", "Avery", "Riley", "Quinn"];
      const lastNames = ["Mercer", "Lee", "Rivera", "Kim", "Brooks", "Patel", "Singh", "Johnson", "Davis", "Chen"];
      const fName = firstNames[i % firstNames.length];
      const lName = lastNames[(i * 3) % lastNames.length];
      const prog = programs[i % programs.length];
      const lvl = levels[i % levels.length];

      await db.execute(
        `INSERT INTO users (id, organization_id, email, password_hash, first_name, last_name, display_name, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
        [userId, orgId, email, studentPasswordHash, fName, lName, `${fName} ${lName}`, now, now]
      );
      await db.execute("INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?);", [userId, "role_student", now]);
      await db.execute(
        `INSERT INTO student_profiles (id, user_id, organization_id, student_number, program, grade_level, enrollment_status, cohort_year, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', 2026, ?, ?);`,
        [profileId, userId, orgId, `STU-2026-${idNum}`, prog, lvl, now, now]
      );
    }



    // 10. Secondary Test Institution (NIS) user for isolation testing
    await db.execute(
      `INSERT INTO users (id, organization_id, email, password_hash, first_name, last_name, display_name, status, created_at, updated_at)
       VALUES ('usr_nis_admin', 'org_nis_01', 'admin@example.test', ?, 'Nexus', 'Admin', 'Nexus Admin', 'active', ?, ?);`,
      [adminPasswordHash, now, now]
    );
    await db.execute("INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES ('usr_nis_admin', 'role_admin', ?);", [now]);

    // 11. Institution Policies for SUT
    const demoPolicies = [
      {
        id: "pol_acad_01",
        type: "academic",
        settings: JSON.stringify({ maxCreditsPerTerm: 18, allowAudit: true, passFailThreshold: 60 }),
      },
      {
        id: "pol_ai_01",
        type: "ai",
        settings: JSON.stringify({
          aiAssistanceEnabled: true,
          preferredProvider: "gemini",
          localOllamaAllowed: true,
          studentAssistanceLevel: "tutor",
        }),
      },
      {
        id: "pol_priv_01",
        type: "privacy",
        settings: JSON.stringify({
          shareRosterWithPeers: false,
          anonymizeGrading: true,
          auditLogRetentionDays: 365,
        }),
      },
    ];

    for (const pol of demoPolicies) {
      await db.execute(
        `INSERT OR REPLACE INTO institution_policies (id, organization_id, policy_type, settings_json, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [pol.id, orgId, pol.type, pol.settings, adminUserId, now]
      );
    }


    // 12. Stage C: Academic Years (2)
    const ay25 = "ay_2025_2026";
    const ay26 = "ay_2026_2027";
    await db.execute(
      `INSERT INTO academic_years (id, organization_id, name, code, start_date, end_date, is_current, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?);`,
      [ay25, orgId, "Academic Year 2025-2026", "AY25-26", "2025-08-25", "2026-05-15", 0, now, now]
    );
    await db.execute(
      `INSERT INTO academic_years (id, organization_id, name, code, start_date, end_date, is_current, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
      [ay26, orgId, "Academic Year 2026-2027", "AY26-27", "2026-08-24", "2027-05-14", 1, now, now]
    );

    // 13. Stage C: Academic Terms (4)
    const terms = [
      { id: "term_fa25", yearId: ay25, name: "Fall 2025", code: "FA25", start: "2025-08-25", end: "2025-12-19", status: "completed" },
      { id: "term_sp26", yearId: ay25, name: "Spring 2026", code: "SP26", start: "2026-01-12", end: "2026-05-15", status: "completed" },
      { id: "term_fa26", yearId: ay26, name: "Fall 2026", code: "FA26", start: "2026-08-24", end: "2026-12-18", status: "active" },
      { id: "term_sp27", yearId: ay26, name: "Spring 2027", code: "SP27", start: "2027-01-11", end: "2027-05-14", status: "upcoming" },
    ];
    for (const t of terms) {
      await db.execute(
        `INSERT OR REPLACE INTO academic_terms (id, organization_id, academic_year_id, name, code, term_type, start_date, end_date, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'semester', ?, ?, ?, ?, ?);`,
        [t.id, orgId, t.yearId, t.name, t.code, t.start, t.end, t.status, now, now]
      );
    }

    // 14. Stage C: Academic Programs (4)
    const progData = [
      { id: "prog_cs", deptId: "dept_cs", name: "Computer Science", code: "BS-CS", type: "bachelors", credits: 128 },
      { id: "prog_dsai", deptId: "dept_cs", name: "Data Science & Artificial Intelligence", code: "BS-DSAI", type: "bachelors", credits: 124 },
      { id: "prog_ee", deptId: "dept_eng", name: "Electrical Engineering", code: "BS-EE", type: "bachelors", credits: 130 },
      { id: "prog_imd", deptId: "dept_arts", name: "Interactive Media & Design", code: "BS-IMD", type: "bachelors", credits: 120 },
    ];
    for (const p of progData) {
      await db.execute(
        `INSERT INTO academic_programs (id, organization_id, department_id, name, code, program_type, required_credits, estimated_duration, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, '4 years', 'active', ?, ?);`,
        [p.id, orgId, p.deptId, p.name, p.code, p.type, p.credits, now, now]
      );
    }

    // 15. Stage C: Courses (8)
    const courseData = [
      { id: "crs_cs101", deptId: "dept_cs", code: "CS-101", title: "Introduction to Programming", level: "introductory", credits: 4, fmt: "hybrid" },
      { id: "crs_cs201", deptId: "dept_cs", code: "CS-201", title: "Data Structures & Algorithms", level: "intermediate", credits: 4, fmt: "in_person" },
      { id: "crs_cs301", deptId: "dept_cs", code: "CS-301", title: "Intelligent Systems & Robotics", level: "advanced", credits: 4, fmt: "lab" },
      { id: "crs_math101", deptId: "dept_math", code: "MATH-101", title: "Calculus & Linear Algebra", level: "introductory", credits: 3, fmt: "in_person" },
      { id: "crs_math201", deptId: "dept_math", code: "MATH-201", title: "Probability & Statistical Learning", level: "intermediate", credits: 3, fmt: "in_person" },
      { id: "crs_eng101", deptId: "dept_eng", code: "ENG-101", title: "Digital Circuit Fundamentals", level: "introductory", credits: 4, fmt: "lab" },
      { id: "crs_eng201", deptId: "dept_eng", code: "ENG-201", title: "Embedded Microprocessors", level: "intermediate", credits: 4, fmt: "lab" },
      { id: "crs_arts101", deptId: "dept_arts", code: "ARTS-101", title: "Spatial & Interactive UI Design", level: "introductory", credits: 3, fmt: "studio" },
    ];
    for (const c of courseData) {
      await db.execute(
        `INSERT INTO courses (id, organization_id, department_id, code, title, academic_level, credit_value, instructional_hours, delivery_format, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 45, ?, 'active', ?, ?);`,
        [c.id, orgId, c.deptId, c.code, c.title, c.level, c.credits, c.fmt, now, now]
      );
    }

    // Course Prerequisites
    const prereqPairs = [
      { courseId: "crs_cs201", prereqId: "crs_cs101" },
      { courseId: "crs_cs301", prereqId: "crs_cs201" },
      { courseId: "crs_math201", prereqId: "crs_math101" },
      { courseId: "crs_eng201", prereqId: "crs_eng101" },
    ];
    for (let idx = 0; idx < prereqPairs.length; idx++) {
      const p = prereqPairs[idx];
      await db.execute(
        `INSERT INTO course_prerequisites (id, course_id, prerequisite_course_id, created_at)
         VALUES (?, ?, ?, ?);`,
        [`prereq_seed_${idx + 1}`, p.courseId, p.prereqId, now]
      );
    }

    // 16. Stage C: Class Sections (12)
    const sectionData = [
      { id: "sec_cs101_a", courseId: "crs_cs101", code: "SEC-01", name: "CS-101 Morning Lecture & Lab", cap: 30, loc: "Room CS-101", eduId: "prof_edu_01", time: "09:00", end: "10:30", days: "Mon,Wed,Fri" },
      { id: "sec_cs101_b", courseId: "crs_cs101", code: "SEC-02", name: "CS-101 Afternoon Section", cap: 30, loc: "Room CS-102", eduId: "prof_edu_05", time: "13:00", end: "14:30", days: "Tue,Thu" },
      { id: "sec_cs201_a", courseId: "crs_cs201", code: "SEC-01", name: "CS-201 Accelerated Algorithms", cap: 25, loc: "Room CS-204", eduId: "prof_edu_01", time: "11:00", end: "12:30", days: "Mon,Wed" },
      { id: "sec_cs301_a", courseId: "crs_cs301", code: "SEC-01", name: "CS-301 Autonomous Robotics Lab", cap: 20, loc: "Robotics Arena CS-R", eduId: "prof_edu_05", time: "14:00", end: "16:00", days: "Tue,Thu" },
      { id: "sec_math101_a", courseId: "crs_math101", code: "SEC-01", name: "MATH-101 Calculus Lecture", cap: 35, loc: "Hall MATH-A", eduId: "prof_edu_02", time: "08:30", end: "10:00", days: "Tue,Thu" },
      { id: "sec_math101_b", courseId: "crs_math101", code: "SEC-02", name: "MATH-101 Honors Calculus", cap: 25, loc: "Room MATH-210", eduId: "prof_edu_06", time: "10:00", end: "11:30", days: "Mon,Wed" },
      { id: "sec_math201_a", courseId: "crs_math201", code: "SEC-01", name: "MATH-201 Statistical Learning", cap: 30, loc: "Room MATH-305", eduId: "prof_edu_02", time: "14:00", end: "15:30", days: "Mon,Wed" },
      { id: "sec_eng101_a", courseId: "crs_eng101", code: "SEC-01", name: "ENG-101 Circuit Workshop", cap: 20, loc: "Lab ENG-10", eduId: "prof_edu_03", time: "10:00", end: "12:00", days: "Tue,Thu" },
      { id: "sec_eng201_a", courseId: "crs_eng201", code: "SEC-01", name: "ENG-201 Microcontroller Lab", cap: 20, loc: "Lab ENG-12", eduId: "prof_edu_03", time: "13:00", end: "15:00", days: "Mon,Wed" },
      { id: "sec_arts101_a", courseId: "crs_arts101", code: "SEC-01", name: "ARTS-101 Spatial UI Studio", cap: 25, loc: "Studio ARTS-3", eduId: "prof_edu_04", time: "09:30", end: "11:30", days: "Tue,Thu" },
      { id: "sec_arts101_b", courseId: "crs_arts101", code: "SEC-02", name: "ARTS-101 Design Practice", cap: 25, loc: "Studio ARTS-4", eduId: "prof_edu_04", time: "13:30", end: "15:30", days: "Mon,Wed" },
      { id: "sec_cs301_b", courseId: "crs_cs301", code: "SEC-02", name: "CS-301 Directed Research Seminar", cap: 15, loc: "Seminar CS-S", eduId: "prof_edu_01", time: "16:00", end: "18:00", days: "Wednesday" },
    ];

    for (const sec of sectionData) {
      await db.execute(
        `INSERT INTO class_sections (id, organization_id, course_id, term_id, campus_id, section_code, section_name, max_enrollment, delivery_format, location, status, start_date, end_date, created_at, updated_at)
         VALUES (?, ?, ?, 'term_fa26', 'camp_sut_main', ?, ?, ?, 'in_person', ?, 'active', '2026-08-24', '2026-12-18', ?, ?);`,
        [sec.id, orgId, sec.courseId, sec.code, sec.name, sec.cap, sec.loc, now, now]
      );

      // Section Educator assignment
      await db.execute(
        `INSERT INTO section_educators (id, organization_id, section_id, educator_id, role, permissions_json, created_at)
         VALUES (?, ?, ?, ?, 'primary_instructor', '{"roster":true,"grades":true,"assignments":true}', ?);`,
        [`sedu_${sec.id}`, orgId, sec.id, sec.eduId, now]
      );

      // Class Schedule
      await db.execute(
        `INSERT INTO class_schedules (id, organization_id, section_id, meeting_type, start_time, end_time, days_of_week, location, status, created_at, updated_at)
         VALUES (?, ?, ?, 'lecture', ?, ?, ?, ?, 'active', ?, ?);`,
        [`sch_${sec.id}`, orgId, sec.id, sec.time, sec.end, sec.days, sec.loc, now, now]
      );
    }

    // 17. Stage C: Enrollments for the 30 Students across sections
    for (let i = 1; i <= 30; i++) {
      const idNum = String(i).padStart(3, "0");
      const profileId = `prof_stu_${idNum}`;
      // Enroll each student into 2 relevant sections
      const targetSec1 = (i % 2 === 1) ? "sec_cs101_a" : "sec_cs101_b";
      const targetSec2 = (i % 3 === 0) ? "sec_math101_a" : "sec_arts101_a";

      await db.execute(
        `INSERT OR IGNORE INTO enrollments (id, organization_id, student_id, section_id, term_id, status, enrolled_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'term_fa26', 'enrolled', ?, ?, ?);`,
        [`enr_${idNum}_1`, orgId, profileId, targetSec1, now, now, now]
      );
      await db.execute(
        `INSERT OR IGNORE INTO enrollments (id, organization_id, student_id, section_id, term_id, status, enrolled_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'term_fa26', 'enrolled', ?, ?, ?);`,
        [`enr_${idNum}_2`, orgId, profileId, targetSec2, now, now, now]
      );
    }

    // 18. Stage C: Curriculum Modules (published and draft)
    await db.execute(
      `INSERT INTO curriculum_modules (id, organization_id, course_id, section_id, title, description, version, status, learning_objectives_json, created_at, updated_at)
       VALUES (?, ?, 'crs_cs101', 'sec_cs101_a', 'Module 1: Computational Thinking', 'Foundations of state, control flow, and decomposition.', '1.0', 'published', '["Understand algorithm logic","Implement conditionals and loops","Decompose subproblems"]', ?, ?);`,
      ["mod_cs101_m1", orgId, now, now]
    );
    await db.execute(
      `INSERT INTO curriculum_modules (id, organization_id, course_id, section_id, title, description, version, status, learning_objectives_json, created_at, updated_at)
       VALUES (?, ?, 'crs_cs101', 'sec_cs101_a', 'Module 2: Memory & Structures', 'Drafting advanced pointer and memory allocation exercises.', '1.1-draft', 'draft', '["Memory safety","Dynamic arrays"]', ?, ?);`,
      ["mod_cs101_m2_draft", orgId, now, now]
    );

    // 19. Stage D: Rubrics (15 synthetic rubrics)
    const rubricTemplates = [
      { id: "rub_code_01", name: "Software Design & Architecture Rubric", criteria: [
        { name: "Code Cleanliness & Style", weight: 0.3, maxPoints: 30, levels: [{ levelName: "Exemplary", points: 30 }, { levelName: "Proficient", points: 25 }, { levelName: "Needs Work", points: 15 }] },
        { name: "Algorithmic Correctness", weight: 0.5, maxPoints: 50, levels: [{ levelName: "Passes All Tests", points: 50 }, { levelName: "Partial Pass", points: 35 }, { levelName: "Fails Core Logic", points: 10 }] },
        { name: "Automated Unit Tests", weight: 0.2, maxPoints: 20, levels: [{ levelName: "High Coverage", points: 20 }, { levelName: "Minimal Tests", points: 10 }, { levelName: "No Tests", points: 0 }] },
      ] },
      { id: "rub_essay_01", name: "Academic Research & Analysis Rubric", criteria: [
        { name: "Thesis & Argumentation", weight: 0.4, maxPoints: 40, levels: [{ levelName: "Compelling & Novel", points: 40 }, { levelName: "Competent", points: 30 }, { levelName: "Weak", points: 15 }] },
        { name: "Evidence & Citations", weight: 0.4, maxPoints: 40, levels: [{ levelName: "Peer-reviewed & Verified", points: 40 }, { levelName: "Adequate Sources", points: 30 }, { levelName: "Missing Citations", points: 10 }] },
        { name: "Structure & Coherence", weight: 0.2, maxPoints: 20, levels: [{ levelName: "Flawless Flow", points: 20 }, { levelName: "Readable", points: 15 }, { levelName: "Disorganized", points: 5 }] },
      ] },
      { id: "rub_lab_01", name: "Laboratory Engineering Report Rubric", criteria: [
        { name: "Hypothesis & Methodology", weight: 0.35, maxPoints: 35, levels: [{ levelName: "Rigorous", points: 35 }, { levelName: "Standard", points: 25 }, { levelName: "Incomplete", points: 10 }] },
        { name: "Data Measurement & Graphs", weight: 0.45, maxPoints: 45, levels: [{ levelName: "Precise", points: 45 }, { levelName: "Minor Errors", points: 35 }, { levelName: "Uncalibrated", points: 15 }] },
        { name: "Error Analysis & Discussion", weight: 0.2, maxPoints: 20, levels: [{ levelName: "Insightful", points: 20 }, { levelName: "Basic", points: 12 }, { levelName: "Missing", points: 0 }] },
      ] },
    ];

    for (let r = 1; r <= 15; r++) {
      const base = rubricTemplates[(r - 1) % rubricTemplates.length];
      const rId = `rub_demo_${String(r).padStart(2, "0")}`;
      await db.execute(
        `INSERT INTO rubrics (id, organization_id, name, description, version, status, criteria_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, '1.0', 'published', ?, ?, ?);`,
        [rId, orgId, `${base.name} (Track ${r})`, `Standardized institutional assessment rubric ${r}`, JSON.stringify(base.criteria), now, now]
      );
    }

    // 20. Stage D: Grading Policies & Categories (8 policies)
    const policyDefs = [
      { id: "pol_cs101_a", sectionId: "sec_cs101_a", method: "weighted_categories", pass: 70.0 },
      { id: "pol_cs101_b", sectionId: "sec_cs101_b", method: "weighted_categories", pass: 70.0 },
      { id: "pol_math101_a", sectionId: "sec_math101_a", method: "total_points", pass: 65.0 },
      { id: "pol_arts101_a", sectionId: "sec_arts101_a", method: "standards_based", pass: 75.0 },
      { id: "pol_eng101_a", sectionId: "sec_eng101_a", method: "weighted_categories", pass: 70.0 },
      { id: "pol_cs201_a", sectionId: "sec_cs201_a", method: "percentage", pass: 60.0 },
      { id: "pol_cs301_a", sectionId: "sec_cs301_a", method: "letter_grade", pass: 70.0 },
      { id: "pol_inst_default", sectionId: null, method: "weighted_categories", pass: 70.0 },
    ];

    for (const p of policyDefs) {
      await db.execute(
        `INSERT INTO grading_policies (id, organization_id, section_id, method, scale_json, pass_threshold, drop_lowest_count, rounding_mode, extra_credit_allowed, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, '{"A": 90, "B": 80, "C": 70, "D": 60, "F": 0}', ?, 0, 'round_half_up', 1, '1.0', ?, ?);`,
        [p.id, orgId, p.sectionId, p.method, p.pass, now, now]
      );
    }

    // Grading categories for CS101-A
    const categoriesCS101 = [
      { id: "cat_cs_hw", name: "Problem Sets & Homework", weight: 0.3 },
      { id: "cat_cs_lab", name: "Hands-on Laboratory Coding", weight: 0.3 },
      { id: "cat_cs_exam", name: "Midterm & Final Exams", weight: 0.4 },
    ];
    for (const cat of categoriesCS101) {
      await db.execute(
        `INSERT INTO grading_categories (id, organization_id, section_id, name, weight, drop_lowest_count, created_at, updated_at)
         VALUES (?, ?, 'sec_cs101_a', ?, ?, 0, ?, ?);`,
        [cat.id, orgId, cat.name, cat.weight, now, now]
      );
    }

    // 21. Stage D: Question Banks & Questions (100 Questions)
    const qb1 = "qb_cs_core";
    const qb2 = "qb_math_discrete";
    const qb3 = "qb_design_studio";

    await db.execute(
      `INSERT INTO question_banks (id, organization_id, name, subject, description, created_by, created_at, updated_at)
       VALUES (?, ?, 'Computer Systems & Logic Question Bank', 'Computer Science', 'Comprehensive bank for CS courses.', 'usr_admin_01', ?, ?);`,
      [qb1, orgId, now, now]
    );
    await db.execute(
      `INSERT INTO question_banks (id, organization_id, name, subject, description, created_by, created_at, updated_at)
       VALUES (?, ?, 'Discrete Mathematics & Graph Bank', 'Mathematics', 'Proofs, recurrence relations, and combinatorial logic.', 'usr_admin_01', ?, ?);`,
      [qb2, orgId, now, now]
    );
    await db.execute(
      `INSERT INTO question_banks (id, organization_id, name, subject, description, created_by, created_at, updated_at)
       VALUES (?, ?, 'Interactive Spatial Design Bank', 'Design', '3D UI, typography, and human factors.', 'usr_admin_01', ?, ?);`,
      [qb3, orgId, now, now]
    );

    // Seed 100 questions
    for (let q = 1; q <= 100; q++) {
      const qBankId = q <= 45 ? qb1 : (q <= 80 ? qb2 : qb3);
      const isMC = q % 3 === 0;
      const isTF = q % 3 === 1;
      const type = isMC ? "multiple_choice" : (isTF ? "true_false" : "short_answer");
      const prompt = `Question ${q}: Determine the asymptotic bounds and algorithmic invariants for structure #${q}.`;
      const options = isMC ? ["O(log N)", "O(N)", "O(N log N)", "O(N^2)"] : (isTF ? ["True", "False"] : []);
      const answer = isMC ? "O(N log N)" : (isTF ? "True" : "Dynamic programming with memoization");

      await db.execute(
        `INSERT INTO questions (
          id, organization_id, question_bank_id, type, prompt, options_json,
          correct_answer_json, scoring_rules_json, explanation, points, difficulty,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '{}', 'Standard proof derivation.', ?, 'medium', ?, ?);`,
        [`q_demo_${String(q).padStart(3, "0")}`, orgId, qBankId, type, prompt, JSON.stringify(options), JSON.stringify(answer), (q % 5 + 1), now, now]
      );
    }

    // 22. Stage D: Coursework Assignments (40 assignments)
    const assignmentTypes = ["homework", "essay", "research_paper", "design_project", "laboratory_exercise", "presentation", "reading_assignment", "practical_exercise"];
    const sectionTargets = ["sec_cs101_a", "sec_cs101_b", "sec_math101_a", "sec_arts101_a", "sec_eng101_a"];

    for (let a = 1; a <= 40; a++) {
      const asgId = `asg_demo_${String(a).padStart(3, "0")}`;
      const secId = sectionTargets[(a - 1) % sectionTargets.length];
      const asgType = assignmentTypes[(a - 1) % assignmentTypes.length];
      const rubricRef = a <= 15 ? `rub_demo_${String(a).padStart(2, "0")}` : null;
      const catRef = secId === "sec_cs101_a" ? (a % 2 === 0 ? "cat_cs_hw" : "cat_cs_lab") : null;
      const isPublished = a <= 32; // 32 published, 8 draft/archived
      const status = a === 40 ? "archived" : (isPublished ? "published" : "draft");
      const daysOffset = (a - 15) * 3; // some in past, some in future
      const dueDate = new Date(now + daysOffset * 86400000).toISOString().split("T")[0];

      await db.execute(
        `INSERT INTO assignments (
          id, organization_id, section_id, course_id, term_id, educator_id,
          title, description, instructions, assignment_type, learning_objectives_json,
          curriculum_module_id, grading_category_id, max_points, rubric_id,
          due_date, accepted_file_types_json, max_file_size_bytes, max_attempts,
          late_policy_json, attachments_json, status, created_at, updated_at
        ) VALUES (?, ?, ?, 'crs_cs101', 'term_fa26', 'usr_edu_01', ?, 'Authoritative syllabus assignment.', 'Submit code or writeup.', ?, '["Core objective"]', 'mod_cs101_m1', ?, 100.0, ?, ?, '["pdf","txt","docx","png","jpg"]', 20971520, 3, '{"allowLate": true, "penaltyPercentPerDay": 10}', '[]', ?, ?, ?);`,
        [
          asgId,
          orgId,
          secId,
          `Assignment ${a}: Core ${asgType.replace("_", " ").toUpperCase()}`,
          asgType,
          catRef,
          rubricRef,
          dueDate,
          status,
          now,
          now,
        ]
      );
    }

    // 23. Stage D: Assessments (10 assessments)
    for (let asm = 1; asm <= 10; asm++) {
      const asmId = `asm_demo_${String(asm).padStart(2, "0")}`;
      const secId = sectionTargets[(asm - 1) % sectionTargets.length];
      const isPublished = asm <= 8;
      const asmType = asm % 3 === 0 ? "exam" : (asm % 3 === 1 ? "quiz" : "practice");
      const qList = [
        { id: `q_demo_${String(asm * 3).padStart(3, "0")}`, type: "multiple_choice", prompt: `Assessment question ${asm}-1`, options: ["A", "B", "C", "D"], correctAnswer: "A", points: 5 },
        { id: `q_demo_${String(asm * 3 + 1).padStart(3, "0")}`, type: "true_false", prompt: `Assessment question ${asm}-2`, options: ["True", "False"], correctAnswer: "True", points: 5 },
        { id: `q_demo_${String(asm * 3 + 2).padStart(3, "0")}`, type: "short_answer", prompt: `Assessment question ${asm}-3`, correctAnswer: "Correct conceptual derivation", points: 10 },
      ];

      await db.execute(
        `INSERT INTO assessments (
          id, organization_id, section_id, title, instructions, assessment_type,
          available_date, closing_date, duration_minutes, max_attempts, questions_json,
          status, result_release_policy, results_published, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'Follow academic integrity guidelines.', ?, '2026-08-25', '2026-12-18', 60, 2, ?, ?, 'immediate', 1, ?, ?);`,
        [
          asmId,
          orgId,
          secId,
          `Assessment ${asm}: Formal ${asmType.toUpperCase()}`,
          asmType,
          JSON.stringify(qList),
          isPublished ? "published" : "draft",
          now,
          now,
        ]
      );
    }

    // 24. Stage D: Submissions (80 submissions)
    for (let s = 1; s <= 80; s++) {
      const subId = `sub_demo_${String(s).padStart(3, "0")}`;
      const stuIndex = ((s - 1) % 30) + 1;
      const stuProfileId = `prof_stu_${String(stuIndex).padStart(3, "0")}`;
      const asgNum = ((s - 1) % 15) + 1; // map across first 15 assignments
      const asgId = `asg_demo_${String(asgNum).padStart(3, "0")}`;
      const isLate = s % 5 === 0 ? 1 : 0;
      const subStatus = s % 8 === 0 ? "returned" : (s % 7 === 0 ? "resubmission_requested" : (isLate ? "late" : "submitted"));

      await db.execute(
        `INSERT INTO submissions (
          id, organization_id, assignment_id, student_id, attempt_number,
          submission_type, submission_content, files_json, submitted_at,
          is_late, status, review_status, revision_history_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 1, 'document_upload', 'Official solution submission with complete work.', '[{"name":"solution.pdf","sizeBytes":1048576,"mimeType":"application/pdf"}]', ?, ?, ?, 'reviewed', '[]', ?, ?);`,
        [subId, orgId, asgId, stuProfileId, now - 86400000, isLate, subStatus, now, now]
      );
    }

    // 25. Stage D: Gradebook Entries (150 grade records)
    for (let g = 1; g <= 150; g++) {
      const grdId = `grd_demo_${String(g).padStart(3, "0")}`;
      const stuIndex = ((g - 1) % 30) + 1;
      const stuProfileId = `prof_stu_${String(stuIndex).padStart(3, "0")}`;
      const asgNum = ((g - 1) % 20) + 1;
      const asgId = `asg_demo_${String(asgNum).padStart(3, "0")}`;
      const secId = "sec_cs101_a";

      const isExcused = g % 25 === 0;
      const isDraft = g % 6 === 0;
      const isCorrected = g % 17 === 0;
      const status = isExcused ? "excused" : (isDraft ? "draft" : (isCorrected ? "corrected" : "published"));

      const earned = isExcused ? null : 65 + (g % 35); // scores between 65 and 99
      const pct = earned !== null ? earned : null;
      const lGrade = pct !== null ? (pct >= 90 ? "A" : (pct >= 80 ? "B" : (pct >= 70 ? "C" : "D"))) : null;

      await db.execute(
        `INSERT INTO gradebook_entries (
          id, organization_id, student_id, section_id, assignment_id,
          points_earned, points_possible, percentage, letter_grade, status,
          educator_id, graded_at, published_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 100.0, ?, ?, ?, 'usr_edu_01', ?, ?, ?, ?);`,
        [grdId, orgId, stuProfileId, secId, asgId, earned, pct, lGrade, status, now, status === "published" || status === "corrected" ? now : null, now, now]
      );
    }

    // 26. Stage D: Academic Feedback (50 records)
    for (let fb = 1; fb <= 50; fb++) {
      const fbId = `fb_demo_${String(fb).padStart(2, "0")}`;
      const subId = `sub_demo_${String(((fb - 1) % 40) + 1).padStart(3, "0")}`;
      const stuIndex = ((fb - 1) % 30) + 1;
      const stuProfileId = `prof_stu_${String(stuIndex).padStart(3, "0")}`;
      const isPrivate = fb % 5 === 0;
      const fbType = isPrivate ? "private_note" : (fb % 4 === 0 ? "revision_request" : "written");
      const isPub = isPrivate ? 0 : 1;
      const content = isPrivate
        ? `Private pedagogical instructor note #${fb}: Monitor student progress on memory allocation.`
        : `Official feedback #${fb}: Well-structured approach. Ensure edge-case coverage on recursive tree depth.`;

      await db.execute(
        `INSERT INTO academic_feedback (
          id, organization_id, submission_id, student_id, educator_id,
          feedback_type, content, attachments_json, is_published, published_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'usr_edu_01', ?, ?, '[]', ?, ?, ?, ?);`,
        [fbId, orgId, subId, stuProfileId, fbType, content, isPub, isPub ? now : null, now, now]
      );
    }

    // 27. Stage E: Attendance Records (200 records across 20 enrolled students x 10 dates)
    const attendanceStatuses = ["present", "present", "present", "late", "excused", "remote", "absent", "partial"];
    for (let d = 1; d <= 10; d++) {
      const attDate = `2026-09-${String(d).padStart(2, "0")}`;
      for (let i = 1; i <= 20; i++) {
        const idNum = String(i).padStart(3, "0");
        const stuProfileId = `prof_stu_${idNum}`;
        const secId = i % 2 === 1 ? "sec_cs101_a" : "sec_cs101_b";
        const attId = `att_demo_${d}_${idNum}`;
        const status = attendanceStatuses[(d + i) % attendanceStatuses.length];
        const recordedBy = i % 2 === 1 ? "usr_edu_01" : "usr_edu_05";
        await db.execute(
          `INSERT INTO attendance_records (
            id, organization_id, section_id, student_id, schedule_id, attendance_date,
            status, recorded_time, recorded_by, notes, is_published, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?);`,
          [
            attId,
            orgId,
            secId,
            stuProfileId,
            `sch_${secId}`,
            attDate,
            status,
            now - (11 - d) * 86400000,
            recordedBy,
            status === "excused" ? "Verified medical/academic excuse" : null,
            now,
            now,
          ]
        );
      }
    }
    await db.execute(
      `INSERT INTO attendance_revisions (
        id, organization_id, attendance_id, previous_status, new_status, reason, changed_by, changed_at
      ) VALUES ('attrev_demo_01', ?, 'att_demo_1_001', 'absent', 'excused', 'Approved lab conflict excuse', 'usr_edu_01', ?);`,
      [orgId, now]
    );

    // 28. Stage E: Learning Resources (30 records + versions)
    const resourceTypes = ["document", "syllabus", "slide_deck", "worksheet", "external_link", "dataset"];
    for (let r = 1; r <= 30; r++) {
      const resId = `res_demo_${String(r).padStart(2, "0")}`;
      const secId = sectionTargets[(r - 1) % sectionTargets.length];
      const rType = resourceTypes[(r - 1) % resourceTypes.length];
      const status = r <= 24 ? "published" : (r <= 28 ? "draft" : "archived");
      const isExternal = rType === "external_link";
      const fileName = isExternal ? null : `resource_${r}_guide.pdf`;
      const storageKey = isExternal ? null : `meta_seed_${r}_guide.pdf`;
      const extUrl = isExternal ? `https://example.test/modules/cs-guide-${r}` : null;

      await db.execute(
        `INSERT INTO learning_resources (
          id, organization_id, course_id, section_id, curriculum_module_id,
          title, description, resource_type, author_name, educator_id,
          storage_key, external_url, file_name, file_size_bytes, mime_type,
          source_attribution, license_info, status, version, created_at, updated_at
        ) VALUES (?, ?, 'crs_cs101', ?, 'mod_cs101_m1', ?, ?, ?, 'Prof. Marcus Chen', 'usr_edu_01', ?, ?, ?, ?, ?, 'SUT Open Courseware', 'CC-BY-4.0', ?, 1, ?, ?);`,
        [
          resId,
          orgId,
          secId,
          `Learning Material ${r}: ${rType.replace("_", " ").toUpperCase()}`,
          `Authoritative instructional resource #${r} for ${secId}.`,
          rType,
          storageKey,
          extUrl,
          fileName,
          isExternal ? 0 : 24576 + r * 512,
          isExternal ? null : "application/pdf",
          status,
          now,
          now,
        ]
      );

      await db.execute(
        `INSERT INTO resource_versions (
          id, organization_id, resource_id, version, storage_key, external_url,
          file_name, file_size_bytes, mime_type, change_summary, created_by, created_at
        ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, 'Initial seeded release', 'usr_edu_01', ?);`,
        [
          `rver_demo_${String(r).padStart(2, "0")}`,
          orgId,
          resId,
          storageKey,
          extUrl,
          fileName,
          isExternal ? 0 : 24576 + r * 512,
          isExternal ? null : "application/pdf",
          now,
        ]
      );
    }

    // 29. Stage E: Educational Media Resources (10 records + transcripts + captions)
    for (let m = 1; m <= 10; m++) {
      const medId = `med_demo_${String(m).padStart(2, "0")}`;
      const secId = sectionTargets[(m - 1) % sectionTargets.length];
      const status = m <= 8 ? "published" : "draft";
      const provider = m % 2 === 0 ? "kaltura" : "institutional_media";

      await db.execute(
        `INSERT INTO media_resources (
          id, organization_id, section_id, educator_id, title, description,
          duration_seconds, media_type, storage_location, external_provider,
          external_url, thumbnail_ref, source_attribution, license_info,
          status, access_restrictions_json, created_at, updated_at
        ) VALUES (?, ?, ?, 'usr_edu_01', ?, ?, ?, 'lecture_recording', ?, ?, ?, ?, 'SUT Media Studio', 'Institutional Use Only', ?, '{"enrolledOnly":true}', ?, ?);`,
        [
          medId,
          orgId,
          secId,
          `Lecture Recording ${m}: Core Foundations`,
          `Recorded classroom session #${m} with synchronized captions and chapter markers.`,
          1800 + m * 300,
          `media/lectures/${medId}.mp4`,
          provider,
          provider === "kaltura" ? `https://cdnapisec.kaltura.com/p/1001/embed/${medId}` : null,
          `media/thumbs/${medId}.jpg`,
          status,
          now,
          now,
        ]
      );

      await db.execute(
        `INSERT INTO media_transcripts (
          id, organization_id, media_id, language, format, content, chapters_json, created_at, updated_at
        ) VALUES (?, ?, ?, 'en', 'text', ?, ?, ?, ?);`,
        [
          `mtrans_demo_${String(m).padStart(2, "0")}`,
          orgId,
          medId,
          `Welcome to Lecture ${m}. Today we cover algorithmic invariants, modular decomposition, and state management.`,
          JSON.stringify([
            { title: "Introduction & Objectives", startSeconds: 0 },
            { title: "Core Theory Walkthrough", startSeconds: 420 },
            { title: "Practical Demonstration", startSeconds: 1100 },
          ]),
          now,
          now,
        ]
      );

      await db.execute(
        `INSERT INTO media_captions (
          id, organization_id, media_id, language, format, content, created_at
        ) VALUES (?, ?, ?, 'en', 'vtt', ?, ?);`,
        [
          `mcap_demo_${String(m).padStart(2, "0")}`,
          orgId,
          medId,
          `WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nWelcome to Lecture ${m}.\n`,
          now,
        ]
      );
    }

    // 30. Stage E: Announcements (20 records)
    for (let an = 1; an <= 20; an++) {
      const annId = `ann_demo_${String(an).padStart(2, "0")}`;
      const isInst = an <= 4;
      const scopeType = isInst ? "institution" : "section";
      const scopeId = isInst ? null : sectionTargets[(an - 1) % sectionTargets.length];
      const status = an <= 16 ? "published" : (an <= 18 ? "draft" : "scheduled");
      const priority = an === 1 ? "urgent" : (an <= 5 ? "high" : "normal");

      await db.execute(
        `INSERT INTO announcements (
          id, organization_id, author_id, scope_type, scope_id, title, message,
          attachments_json, priority, publication_date, expiration_date, status,
          requires_acknowledgment, revision_history_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?, '2026-09-01', '2027-12-31', ?, ?, '[]', ?, ?);`,
        [
          annId,
          orgId,
          isInst ? "usr_admin_01" : "usr_edu_01",
          scopeType,
          scopeId,
          isInst ? `Campus Notice ${an}: Academic Calendar Update` : `Section Announcement ${an}: Weekly Lab Guidance`,
          `Authoritative notice #${an}: Please review syllabus updates and lab safety protocols before Friday.`,
          priority,
          status,
          an <= 3 ? 1 : 0,
          now,
          now,
        ]
      );

      if (scopeId) {
        await db.execute(
          `INSERT INTO announcement_audiences (
            id, organization_id, announcement_id, target_type, target_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?);`,
          [`aaud_demo_${String(an).padStart(2, "0")}`, orgId, annId, scopeType, scopeId, now]
        );
      }
    }

    // 31. Stage E: Academic Calendar Events (40 events: 12 schedules + 15 assignments + 5 assessments + 8 institutional/manual)
    for (const sec of sectionData) {
      await db.execute(
        `INSERT INTO calendar_events (
          id, organization_id, event_source, event_type, section_id, title, description,
          start_time, end_time, timezone, recurrence_rule, location,
          audience_scope, audience_id, source_record_type, source_record_id,
          status, created_by, created_at, updated_at
        ) VALUES (?, ?, 'class_schedule', 'class_meeting', ?, ?, ?, ?, ?, 'America/New_York', ?, ?, 'section', ?, 'class_schedule', ?, 'active', 'usr_admin_01', ?, ?);`,
        [
          `cal_sch_${sec.id}`,
          orgId,
          sec.id,
          sec.name,
          `Scheduled class meeting (${sec.days})`,
          `2026-09-01T${sec.time}:00`,
          `2026-09-01T${sec.end}:00`,
          `WEEKLY:${sec.days}`,
          sec.loc,
          sec.id,
          `sch_${sec.id}`,
          now,
          now,
        ]
      );
    }

    for (let a = 1; a <= 15; a++) {
      const asgId = `asg_demo_${String(a).padStart(3, "0")}`;
      const secId = sectionTargets[(a - 1) % sectionTargets.length];
      const dueDay = new Date(now + (a - 15) * 3 * 86400000).toISOString().split("T")[0];
      await db.execute(
        `INSERT INTO calendar_events (
          id, organization_id, event_source, event_type, section_id, title, description,
          start_time, end_time, timezone, audience_scope, audience_id,
          source_record_type, source_record_id, status, created_by, created_at, updated_at
        ) VALUES (?, ?, 'assignment', 'assignment_due', ?, ?, 'Assignment deadline', ?, ?, 'America/New_York', 'section', ?, 'assignment', ?, 'active', 'usr_edu_01', ?, ?);`,
        [
          `cal_asg_${String(a).padStart(3, "0")}`,
          orgId,
          secId,
          `Due: Assignment ${a}`,
          `${dueDay}T23:59:00`,
          `${dueDay}T23:59:00`,
          secId,
          asgId,
          now,
          now,
        ]
      );
    }

    for (let asm = 1; asm <= 5; asm++) {
      const asmId = `asm_demo_${String(asm).padStart(2, "0")}`;
      const secId = sectionTargets[(asm - 1) % sectionTargets.length];
      await db.execute(
        `INSERT INTO calendar_events (
          id, organization_id, event_source, event_type, section_id, title, description,
          start_time, end_time, timezone, audience_scope, audience_id,
          source_record_type, source_record_id, status, created_by, created_at, updated_at
        ) VALUES (?, ?, 'assessment', 'assessment_window', ?, ?, 'Formal assessment window', '2026-10-15T09:00:00', '2026-10-15T11:00:00', 'America/New_York', 'section', ?, 'assessment', ?, 'active', 'usr_edu_01', ?, ?);`,
        [`cal_asm_${String(asm).padStart(2, "0")}`, orgId, secId, `Assessment ${asm} Window`, secId, asmId, now, now]
      );
    }

    for (let ev = 1; ev <= 8; ev++) {
      const day = String(ev + 10).padStart(2, "0");
      await db.execute(
        `INSERT INTO calendar_events (
          id, organization_id, event_source, event_type, section_id, title, description,
          start_time, end_time, timezone, location, audience_scope,
          source_record_type, source_record_id, status, created_by, created_at, updated_at
        ) VALUES (?, ?, 'institutional', 'academic_milestone', NULL, ?, 'Official institutional calendar milestone', ?, ?, 'America/New_York', 'Main Campus', 'institution', NULL, NULL, 'active', 'usr_admin_01', ?, ?);`,
        [
          `cal_inst_${String(ev).padStart(2, "0")}`,
          orgId,
          `University Academic Milestone #${ev}`,
          `2026-10-${day}T09:00:00`,
          `2026-10-${day}T17:00:00`,
          now,
          now,
        ]
      );
    }

    // 32. Stage E: Conversations & Messages (15 conversations, 60 messages)
    for (let c = 1; c <= 15; c++) {
      const convId = `conv_demo_${String(c).padStart(2, "0")}`;
      const stuNum = String(c).padStart(3, "0");
      const stuUserId = `usr_stu_${stuNum}`;
      const eduUserId = c % 2 === 1 ? "usr_edu_01" : "usr_edu_02";
      const secId = c % 2 === 1 ? "sec_cs101_a" : "sec_math101_a";

      await db.execute(
        `INSERT INTO conversations (
          id, organization_id, subject, conversation_type, section_id,
          created_by, status, retention_days, last_message_at, created_at, updated_at
        ) VALUES (?, ?, ?, 'direct', ?, ?, 'active', 365, ?, ?, ?);`,
        [convId, orgId, `Academic Advising Thread #${c}`, secId, eduUserId, now - c * 10000, now, now]
      );

      await db.execute(
        `INSERT INTO conversation_participants (
          id, organization_id, conversation_id, user_id, role, joined_at, last_read_at
        ) VALUES (?, ?, ?, ?, 'educator', ?, ?);`,
        [`cpart_demo_${c}_edu`, orgId, convId, eduUserId, now, now]
      );
      await db.execute(
        `INSERT INTO conversation_participants (
          id, organization_id, conversation_id, user_id, role, joined_at, last_read_at
        ) VALUES (?, ?, ?, ?, 'student', ?, NULL);`,
        [`cpart_demo_${c}_stu`, orgId, convId, stuUserId, now]
      );

      for (let m = 1; m <= 4; m++) {
        const msgId = `msg_demo_${String(c).padStart(2, "0")}_${m}`;
        const sender = m % 2 === 1 ? eduUserId : stuUserId;
        await db.execute(
          `INSERT INTO messages (
            id, organization_id, conversation_id, sender_id, body,
            delivery_status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'delivered', ?, ?);`,
          [
            msgId,
            orgId,
            convId,
            sender,
            `Coursework message #${m} in thread ${c}: Let us review your progress during office hours.`,
            now - (5 - m) * 1000,
            now,
          ]
        );
      }
    }

    // 33. Stage E: Discussion Boards, Topics (12), and Posts
    await db.execute(
      `INSERT INTO discussion_boards (
        id, organization_id, course_id, section_id, curriculum_module_id, title, description, status, created_by, created_at, updated_at
      ) VALUES ('dbrd_cs101_a', ?, 'crs_cs101', 'sec_cs101_a', 'mod_cs101_m1', 'CS-101 Course Forum', 'Primary classroom discussion board', 'open', 'usr_edu_01', ?, ?);`,
      [orgId, now, now]
    );

    for (let t = 1; t <= 12; t++) {
      const topId = `dtop_demo_${String(t).padStart(2, "0")}`;
      const secId = sectionTargets[(t - 1) % sectionTargets.length];
      const status = t === 12 ? "draft" : (t === 11 ? "locked" : "open");
      const pinned = t <= 2 ? 1 : 0;

      await db.execute(
        `INSERT INTO discussion_topics (
          id, organization_id, board_id, section_id, author_id, title, body,
          attachments_json, is_pinned, status, grading_enabled, max_points, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'usr_edu_01', ?, ?, '[]', ?, ?, ?, ?, ?, ?);`,
        [
          topId,
          orgId,
          secId === "sec_cs101_a" ? "dbrd_cs101_a" : null,
          secId,
          `Discussion Topic ${t}: Week ${t} Seminar`,
          `Discuss key architectural tradeoffs and edge cases from Week ${t} readings.`,
          pinned,
          status,
          t <= 4 ? 1 : 0,
          t <= 4 ? 10 : null,
          now,
          now,
        ]
      );

      if (status !== "draft") {
        const rootPostId = `dpost_demo_${String(t).padStart(2, "0")}_1`;
        const replyPostId = `dpost_demo_${String(t).padStart(2, "0")}_2`;
        await db.execute(
          `INSERT INTO discussion_posts (
            id, organization_id, topic_id, author_id, parent_post_id, content,
            attachments_json, is_moderated, created_at, updated_at
          ) VALUES (?, ?, ?, 'usr_stu_001', NULL, ?, '[]', 0, ?, ?);`,
          [rootPostId, orgId, topId, `Initial student analysis for Topic ${t}.`, now - 5000, now]
        );
        await db.execute(
          `INSERT INTO discussion_posts (
            id, organization_id, topic_id, author_id, parent_post_id, content,
            attachments_json, is_moderated, created_at, updated_at
          ) VALUES (?, ?, ?, 'usr_edu_01', ?, ?, '[]', 0, ?, ?);`,
          [replyPostId, orgId, topId, rootPostId, `Great observation on Topic ${t} — consider time-space complexity too.`, now - 2000, now]
        );
      }
    }

    // 34. Stage E: Notifications (100 records)
    const ntfCategories = ["assignment", "grade", "announcement", "attendance", "material", "message"];
    for (let n = 1; n <= 100; n++) {
      const stuIdx = ((n - 1) % 30) + 1;
      const recipientId = `usr_stu_${String(stuIdx).padStart(3, "0")}`;
      const cat = ntfCategories[(n - 1) % ntfCategories.length];
      const ntfId = `ntf_demo_${String(n).padStart(3, "0")}`;
      const isRead = n % 3 === 0 ? now - 3600000 : null;

      await db.execute(
        `INSERT INTO notifications (
          id, organization_id, recipient_id, category, event_type, title, description,
          source_type, source_id, priority, dedupe_key, delivery_status, read_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'normal', ?, 'delivered', ?, ?);`,
        [
          ntfId,
          orgId,
          recipientId,
          cat,
          `${cat}.updated`,
          `Academic Update #${n}`,
          `Authoritative institutional ${cat} notification #${n}.`,
          cat,
          `src_${n}`,
          `seed_ntf_${n}`,
          isRead,
          now - n * 60000,
        ]
      );
    }

    // 35. Stage E: Student Support Services (6 services), Providers (6), Appointments (15)
    const supportServicesSeed = [
      { id: "svc_advising", dept: "Academic Affairs", name: "Academic Advising Center", type: "advising", email: "advising@example.test", phone: "+1-555-0201", provUser: "usr_edu_01", provTitle: "Faculty Academic Advisor", office: "Hall A-204" },
      { id: "svc_tutoring", dept: "Learning Commons", name: "STEM Tutoring Studio", type: "tutoring", email: "tutoring@example.test", phone: "+1-555-0202", provUser: "usr_edu_02", provTitle: "Lead Mathematics Tutor", office: "Commons B-102" },
      { id: "svc_accessibility", dept: "Student Success", name: "Accessibility & Accommodations Office", type: "accessibility", email: "access@example.test", phone: "+1-555-0203", provUser: "usr_edu_04", provTitle: "Accommodations Coordinator", office: "Success C-110" },
      { id: "svc_counseling", dept: "Campus Wellness", name: "Student Counseling & Wellness", type: "counseling", email: "wellness@example.test", phone: "+1-555-0204", provUser: "usr_edu_06", provTitle: "Student Wellness Counselor", office: "Wellness Suite 300" },
      { id: "svc_career", dept: "Career Center", name: "Career & Co-op Advising", type: "career", email: "careers@example.test", phone: "+1-555-0205", provUser: "usr_edu_03", provTitle: "Engineering Career Advisor", office: "Innovation 402" },
      { id: "svc_tech_lib", dept: "Information Technology", name: "Library & Educational Tech Helpdesk", type: "technical_support", email: "helpdesk@example.test", phone: "+1-555-0206", provUser: "usr_edu_05", provTitle: "Instructional Technologist", office: "Library Ground" },
    ];

    for (let sIdx = 0; sIdx < supportServicesSeed.length; sIdx++) {
      const s = supportServicesSeed[sIdx];
      await db.execute(
        `INSERT INTO student_services (
          id, organization_id, department, name, service_type, description,
          availability_json, contact_email, contact_phone, appointment_required,
          status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, '{"days":["Mon","Tue","Wed","Thu","Fri"],"hours":"09:00-17:00"}', ?, ?, 1, 'active', ?, ?);`,
        [s.id, orgId, s.dept, s.name, s.type, `Official institutional support service: ${s.name}`, s.email, s.phone, now, now]
      );

      await db.execute(
        `INSERT INTO service_providers (
          id, organization_id, service_id, user_id, title, bio, office_location, office_hours_json, is_active, created_at
        ) VALUES (?, ?, ?, ?, ?, 'Certified institutional support specialist.', ?, '{"Mon":"10:00-12:00","Wed":"14:00-16:00"}', 1, ?);`,
        [`sprov_demo_${sIdx + 1}`, orgId, s.id, s.provUser, s.provTitle, s.office, now]
      );
    }

    for (let ap = 1; ap <= 15; ap++) {
      const svc = supportServicesSeed[(ap - 1) % supportServicesSeed.length];
      const stuProfileId = `prof_stu_${String(ap).padStart(3, "0")}`;
      const day = String(ap + 14).padStart(2, "0"); // 2026-09-15 .. 2026-09-29
      const isSens = svc.type === "counseling" || svc.type === "accessibility" ? 1 : 0;
      const status = ap <= 10 ? "confirmed" : (ap <= 13 ? "requested" : "completed");

      await db.execute(
        `INSERT INTO appointments (
          id, organization_id, service_id, student_id, provider_id,
          scheduled_start, scheduled_end, duration_minutes, location, status,
          student_notes, provider_notes_private, is_sensitive, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 30, ?, ?, ?, ?, ?, ?, ?);`,
        [
          `appt_demo_${String(ap).padStart(2, "0")}`,
          orgId,
          svc.id,
          stuProfileId,
          svc.provUser,
          `2026-09-${day}T10:00:00Z`,
          `2026-09-${day}T10:30:00Z`,
          svc.office,
          status,
          `Student request #${ap} for ${svc.name}`,
          `Confidential provider assessment note #${ap}`,
          isSens,
          now,
          now,
        ]
      );
    }

    // 36. Stage E: Initial Synchronization Events (25 events)
    for (let se = 1; se <= 25; se++) {
      const scope = se <= 5 ? "institution" : "section";
      const scopeId = se <= 5 ? orgId : sectionTargets[(se - 1) % sectionTargets.length];
      const entityType = se <= 5 ? "announcement" : (se <= 12 ? "calendar_event" : (se <= 18 ? "learning_resource" : "assignment"));
      await db.execute(
        `INSERT INTO synchronization_events (
          id, organization_id, entity_type, entity_id, action, version,
          payload_json, source_system, access_scope, scope_id, recorded_at
        ) VALUES (?, ?, ?, ?, 'upsert', 1, ?, 'foundry-server', ?, ?, ?);`,
        [
          `sync_seed_${String(se).padStart(2, "0")}`,
          orgId,
          entityType,
          `seed_entity_${se}`,
          JSON.stringify({ seeded: true, index: se, entityType }),
          scope,
          scopeId,
          now - (26 - se) * 1000,
        ]
      );
    }
  });

  console.log("[DemoSeed] Successfully seeded Stage A-E demonstration ecosystem.");
}

// Allow direct CLI execution
if (process.argv[1] && process.argv[1].endsWith("demo_seed.ts")) {
  seedDemoData()
    .then(() => {
      console.log("[DemoSeed] Finished seeding.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("[DemoSeed] Seeding failed:", err);
      process.exit(1);
    });
}
