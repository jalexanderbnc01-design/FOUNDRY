/**
 * FOUNDRY — Semester Simulation 01 (Fall 2026, Solaris University of Technology)
 * Deterministic academic dataset generator (zero AI token consumption).
 * All synthetic records carry `isDemo: true` and `demo_*` identifiers so they stay
 * cleanly separated from real student records and external Google accounts.
 */

export interface SimCourse {
  id: string;
  code: string;
  name: string;
  subject: string;
  term: string;
  instructor: string;
  instructorEmail: string;
  credits: number;
  currentGrade: number;
  letterGrade: string;
  days: string[];
  time: string;
  location: string;
  category: string;
  color: string;
  description: string;
  isDemo: true;
}

export interface SimAssignment {
  id: string;
  courseId: string;
  title: string;
  description: string;
  dueDate: string;
  dueLabel: string;
  progress: number;
  status: "not_started" | "in_progress" | "submitted" | "graded";
  weight: number;
  points: number;
  featured?: boolean;
  isDemo: true;
}

export interface SimExam {
  id: string;
  courseId: string;
  title: string;
  kind: "final" | "midterm" | "quiz";
  date: string;
  dateLabel: string;
  time: string;
  location: string;
  weight: number;
  preparation: number;
  isDemo: true;
}

export interface SimGradeRecord {
  id: string;
  courseId: string;
  title: string;
  category: string;
  score: number;
  maxScore: number;
  percentage: number;
  status: "Published";
  gradedAt: string;
  featured?: boolean;
  isDemo: true;
}

export interface SimPlannerWeek {
  week: number;
  dateRange: string;
  phase: string;
  summary: string;
  focusCourses: string[];
  milestones: string[];
  isDemo: true;
}

export interface SimCalendarEvent {
  id: string;
  courseId: string;
  title: string;
  category: "class" | "assignment" | "exam" | "study";
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  source: "demo_semester";
  readOnly: boolean;
  isDemo: true;
}

export interface SimNotification {
  id: string;
  courseId: string;
  kind: "grade" | "deadline" | "announcement" | "exam" | "peer";
  title: string;
  detail: string;
  timeLabel: string;
  read: boolean;
  isDemo: true;
}

export interface SimTeacherFeedback {
  id: string;
  courseId: string;
  teacherName: string;
  assignmentTitle: string;
  comment: string;
  scoreLabel: string;
  dateLabel: string;
  isDemo: true;
}

export interface SimResearchProject {
  id: string;
  title: string;
  courseId: string;
  advisor: string;
  status: string;
  progress: number;
  summary: string;
  sourceIds: string[];
  isDemo: true;
}

export interface SimClassmate {
  id: string;
  name: string;
  handle: string;
  major: string;
  year: string;
  avatar: string;
  sharedCourses: string[];
  bio: string;
  isDemo: true;
}

export interface SimAnnouncement {
  id: string;
  courseId: string;
  author: string;
  title: string;
  body: string;
  timeLabel: string;
  priority: "normal" | "high";
  isDemo: true;
}

export interface SimFeedPost {
  id: string;
  courseId: string;
  user: string;
  authorName: string;
  location: string;
  avatar: string;
  image: string;
  likes: number;
  liked: boolean;
  saved: boolean;
  kind: "note" | "announcement" | "lab" | "discussion";
  caption: string;
  time: string;
  comments: Array<{ user: string; text: string }>;
  isDemo: true;
}

export interface SimFeedStory {
  id: string;
  courseId: string;
  user: string;
  avatar: string;
  img: string;
  caption: string;
  isDemo: true;
}

export interface SimResearchSource {
  id: string;
  courseId: string;
  title: string;
  authors: string;
  venue: string;
  year: number;
  summary: string;
  tags: string[];
  isDemo: true;
}

export const FALL_2026_BASE_TS = new Date("2026-11-28T09:00:00Z").getTime();

export const STUDENT_PROFILE_SIM = {
  id: "usr_stu_alex_rivera",
  displayName: "Alex Rivera",
  studentId: "ST-2026-0042",
  email: "alex.rivera@example.test",
  institution: "Solaris University of Technology",
  institutionCode: "SUT",
  program: "Computer Science & Engineering",
  academicYear: "Sophomore",
  semester: "Fall 2026",
  semesterStart: "2026-08-24",
  semesterEnd: "2026-12-18",
  semesterDates: "August 24 – December 18",
  creditHours: 15,
  xp: 1450,
  gpa: 3.62,
  academicStatus: "Active",
  bio: "Computer Science & Engineering · Sophomore · Fall 2026",
  location: "Solaris University of Technology",
  avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80",
  isDemo: true as const,
};

export const COURSES_SIM: SimCourse[] = [
  {
    id: "CS-304",
    code: "CS-304",
    name: "Computer Architecture",
    subject: "Computer Architecture",
    term: "Fall 2026",
    instructor: "Dr. Ryan Chen",
    instructorEmail: "r.chen@example.test",
    credits: 3,
    currentGrade: 88,
    letterGrade: "B+",
    days: ["Mon", "Wed"],
    time: "9:00–10:15 AM",
    location: "Technology 204",
    category: "Computing",
    color: "#3b82f6",
    description: "Instruction set architecture, 5-stage pipelining, hazard mitigation, cache coherence protocols (MSI/MESI), and virtual memory.",
    isDemo: true,
  },
  {
    id: "MATH-240",
    code: "MATH-240",
    name: "Linear Algebra",
    subject: "Linear Algebra",
    term: "Fall 2026",
    instructor: "Prof. Elena Brooks",
    instructorEmail: "e.brooks@example.test",
    credits: 3,
    currentGrade: 94,
    letterGrade: "A",
    days: ["Mon", "Wed"],
    time: "11:00–12:15 PM",
    location: "Science 108",
    category: "Mathematics",
    color: "#10b981",
    description: "Vector spaces, matrix factorizations, eigenvalues & eigenvectors, orthogonality, spectral theorem, and SVD applications.",
    isDemo: true,
  },
  {
    id: "PHYS-210",
    code: "PHYS-210",
    name: "Electromagnetism",
    subject: "Electromagnetism",
    term: "Fall 2026",
    instructor: "Dr. Marcus Patel",
    instructorEmail: "m.patel@example.test",
    credits: 3,
    currentGrade: 82,
    letterGrade: "B",
    days: ["Tue", "Thu"],
    time: "9:30–10:45 AM",
    location: "Science Lab 310",
    category: "Science",
    color: "#f59e0b",
    description: "Electrostatics, Gauss's law, magnetostatics, Faraday induction, AC circuit analysis, and Maxwell's equations.",
    isDemo: true,
  },
  {
    id: "ENG-205",
    code: "ENG-205",
    name: "Technical Writing",
    subject: "Technical Writing",
    term: "Fall 2026",
    instructor: "Prof. Sarah Morgan",
    instructorEmail: "s.morgan@example.test",
    credits: 3,
    currentGrade: 96,
    letterGrade: "A",
    days: ["Tue", "Thu"],
    time: "1:00–2:15 PM",
    location: "Humanities 105",
    category: "Writing",
    color: "#a855f7",
    description: "Engineering proposals, systems documentation, clarity for technical audiences, evidence synthesis, and research presentations.",
    isDemo: true,
  },
  {
    id: "DES-310",
    code: "DES-310",
    name: "Universal Design",
    subject: "Universal Design",
    term: "Fall 2026",
    instructor: "Prof. Maya Thompson",
    instructorEmail: "m.thompson@example.test",
    credits: 3,
    currentGrade: 91,
    letterGrade: "A-",
    days: ["Fri"],
    time: "10:00 AM–12:30 PM",
    location: "Design Studio 401",
    category: "Design",
    color: "#ec4899",
    description: "Inclusive human-computer interaction, WCAG accessibility engineering, assistive hardware ergonomics, and multimodal interfaces.",
    isDemo: true,
  },
];

export const TEACHERS_SIM = COURSES_SIM.map((c, idx) => ({
  id: `demo_teacher_${idx + 1}`,
  name: c.instructor,
  email: c.instructorEmail,
  department: c.category,
  courseId: c.id,
  courseName: c.name,
  office: c.location.replace(/\d+$/, (n) => String(Number(n) + 12)),
  officeHours: idx % 2 === 0 ? "Wed 2:30–4:00 PM" : "Thu 3:00–4:30 PM",
  isDemo: true as const,
}));

export function buildSimulationBundle() {
  const teachers = TEACHERS_SIM;
  const studentProfile = STUDENT_PROFILE_SIM;
  const courses = COURSES_SIM;

  // --- 1. ASSIGNMENTS (10 exact featured + 30 completed/earlier = 40 total) ---
  const featuredAssignments: SimAssignment[] = [
    {
      id: "demo_assign_cs304_1",
      courseId: "CS-304",
      title: "Cache Coherence Quiz",
      description: "Snooping MSI/MESI coherence state transitions, invalidation queues, and false-sharing analysis.",
      dueDate: "2026-11-30",
      dueLabel: "Nov 30",
      progress: 75,
      status: "in_progress",
      weight: 0.1,
      points: 40,
      featured: true,
      isDemo: true,
    },
    {
      id: "demo_assign_cs304_2",
      courseId: "CS-304",
      title: "CPU Simulator Build",
      description: "Cycle-accurate 5-stage RISC-V pipelined simulator with data forwarding and 2-bit branch predictor.",
      dueDate: "2026-12-03",
      dueLabel: "Dec 3",
      progress: 45,
      status: "in_progress",
      weight: 0.2,
      points: 100,
      featured: true,
      isDemo: true,
    },
    {
      id: "demo_assign_math240_1",
      courseId: "MATH-240",
      title: "Eigenvector Worksheet",
      description: "Characteristic polynomials, eigenspace basis proofs, and diagonalization of symmetric operators.",
      dueDate: "2026-12-02",
      dueLabel: "Dec 2",
      progress: 100,
      status: "submitted",
      weight: 0.1,
      points: 50,
      featured: true,
      isDemo: true,
    },
    {
      id: "demo_assign_math240_2",
      courseId: "MATH-240",
      title: "Matrix Transformation Project",
      description: "SVD low-rank approximation and orthonormal QR projection pipeline in Python/NumPy.",
      dueDate: "2026-12-07",
      dueLabel: "Dec 7",
      progress: 60,
      status: "in_progress",
      weight: 0.15,
      points: 100,
      featured: true,
      isDemo: true,
    },
    {
      id: "demo_assign_phys210_1",
      courseId: "PHYS-210",
      title: "Magnetic Field Lab",
      description: "Helmholtz coil axial field calibration, Biot-Savart fit, and Hall probe uncertainty propagation.",
      dueDate: "2026-12-04",
      dueLabel: "Dec 4",
      progress: 30,
      status: "in_progress",
      weight: 0.12,
      points: 100,
      featured: true,
      isDemo: true,
    },
    {
      id: "demo_assign_phys210_2",
      courseId: "PHYS-210",
      title: "Circuit Analysis Report",
      description: "Driven RLC resonance phase sweep, quality factor Q measurements, and impedance phasor diagrams.",
      dueDate: "2026-12-08",
      dueLabel: "Dec 8",
      progress: 0,
      status: "not_started",
      weight: 0.12,
      points: 100,
      featured: true,
      isDemo: true,
    },
    {
      id: "demo_assign_eng205_1",
      courseId: "ENG-205",
      title: "Technical Research Essay",
      description: "1,800-word synthesis paper on deterministic local-first educational tooling and architectural accessibility.",
      dueDate: "2026-12-05",
      dueLabel: "Dec 5",
      progress: 80,
      status: "in_progress",
      weight: 0.2,
      points: 100,
      featured: true,
      isDemo: true,
    },
    {
      id: "demo_assign_eng205_2",
      courseId: "ENG-205",
      title: "Research Presentation",
      description: "12-slide executive walkthrough of Technical Research Essay with data figures and speaker notes.",
      dueDate: "2026-12-10",
      dueLabel: "Dec 10",
      progress: 20,
      status: "in_progress",
      weight: 0.15,
      points: 100,
      featured: true,
      isDemo: true,
    },
    {
      id: "demo_assign_des310_1",
      courseId: "DES-310",
      title: "Accessible Product Design",
      description: "Tactile & screen-reader ergonomic redesign of a portable lab multimeter with WCAG AAA contrast.",
      dueDate: "2026-12-09",
      dueLabel: "Dec 9",
      progress: 65,
      status: "in_progress",
      weight: 0.18,
      points: 100,
      featured: true,
      isDemo: true,
    },
    {
      id: "demo_assign_des310_2",
      courseId: "DES-310",
      title: "Universal Design Portfolio",
      description: "Cumulative Fall 2026 case-study portfolio documenting audit findings, assistive prototypes, and usability metrics.",
      dueDate: "2026-12-16",
      dueLabel: "Dec 16",
      progress: 40,
      status: "in_progress",
      weight: 0.25,
      points: 100,
      featured: true,
      isDemo: true,
    },
  ];

  const earlierAssignmentTemplates: Record<string, Array<{ title: string; due: string; dueLabel: string; desc: string }>> = {
    "CS-304": [
      { title: "RISC-V Assembly Lab", due: "2026-09-11", dueLabel: "Sep 11", desc: "Recursion & calling convention lab in RARS." },
      { title: "ALU & Datapath Design", due: "2026-09-25", dueLabel: "Sep 25", desc: "32-bit carry-lookahead adder and ALU control logic." },
      { title: "Single-Cycle Control Lab", due: "2026-10-09", dueLabel: "Oct 9", desc: "Timing critical path evaluation across memory ops." },
      { title: "Processor Architecture Quiz", due: "2026-10-16", dueLabel: "Oct 16", desc: "ISA encoding and CPI speedup quiz." },
      { title: "Pipelining Laboratory", due: "2026-10-30", dueLabel: "Oct 30", desc: "Stall detection and EX-to-EX forwarding verification." },
      { title: "Set-Associative Cache Trace", due: "2026-11-13", dueLabel: "Nov 13", desc: "LRU replacement miss rate simulation on SPEC traces." },
    ],
    "MATH-240": [
      { title: "Gaussian Elimination Set", due: "2026-09-09", dueLabel: "Sep 9", desc: "RREF systems and parametric solution sets." },
      { title: "Vector Space Basis Proofs", due: "2026-09-23", dueLabel: "Sep 23", desc: "Linear independence, span, and rank-nullity proofs." },
      { title: "Matrix Operations", due: "2026-10-07", dueLabel: "Oct 7", desc: "LU factorization and block matrix inversion exercises." },
      { title: "Determinants & Cofactors", due: "2026-10-21", dueLabel: "Oct 21", desc: "Geometric volume scaling and Cramer's rule." },
      { title: "Orthogonal Projections Lab", due: "2026-11-04", dueLabel: "Nov 4", desc: "Gram-Schmidt orthonormalization and least squares." },
      { title: "Inner Product Spaces Set", due: "2026-11-18", dueLabel: "Nov 18", desc: "Adjoint operators and spectral decomposition practice." },
    ],
    "PHYS-210": [
      { title: "Coulomb Vector Integration", due: "2026-09-10", dueLabel: "Sep 10", desc: "Continuous charge distribution field integration." },
      { title: "Gauss Law Symmetry Lab", due: "2026-09-24", dueLabel: "Sep 24", desc: "Spherical & cylindrical Gaussian surface flux." },
      { title: "Electric Fields Quiz", due: "2026-10-08", dueLabel: "Oct 8", desc: "Potential gradient and equipotential mapping quiz." },
      { title: "Dielectric Capacitor Bench", due: "2026-10-22", dueLabel: "Oct 22", desc: "Parallel-plate permittivity and energy density lab." },
      { title: "DC Kirchhoff Network Lab", due: "2026-11-05", dueLabel: "Nov 5", desc: "Bridge circuit nodal analysis and Thevenin equivalents." },
      { title: "Faraday Induction Experiment", due: "2026-11-19", dueLabel: "Nov 19", desc: "Time-varying flux EMF and Lenz's law measurements." },
    ],
    "ENG-205": [
      { title: "Audience Persona Brief", due: "2026-09-10", dueLabel: "Sep 10", desc: "Stakeholder matrix for mixed engineering/executive readers." },
      { title: "API Endpoint Spec Memo", due: "2026-09-24", dueLabel: "Sep 24", desc: "Concise REST contract and error taxonomy draft." },
      { title: "Research Proposal", due: "2026-10-08", dueLabel: "Oct 8", desc: "Problem framing, annotated bibliography, and timeline." },
      { title: "Usability Audit Report", due: "2026-10-22", dueLabel: "Oct 22", desc: "Severity rubric for installation quickstart docs." },
      { title: "Technical Documentation", due: "2026-11-06", dueLabel: "Nov 6", desc: "Complete architecture guide with diagrams and ADR." },
      { title: "Peer Editing Workshop II", due: "2026-11-20", dueLabel: "Nov 20", desc: "Plain-language revision and active voice review." },
    ],
    "DES-310": [
      { title: "7 Principles Field Audit", due: "2026-09-11", dueLabel: "Sep 11", desc: "Campus wayfinding critique mapped to UD principles." },
      { title: "Color Contrast & Type Lab", due: "2026-09-25", dueLabel: "Sep 25", desc: "WCAG 2.2 AA/AAA token verification across dark themes." },
      { title: "Accessibility Analysis", due: "2026-10-09", dueLabel: "Oct 9", desc: "Screen reader focus-order and ARIA landmark audit." },
      { title: "Tactile Control Study", due: "2026-10-23", dueLabel: "Oct 23", desc: "Physical rotary & tactile affordance mockup." },
      { title: "Design Concept Review", due: "2026-11-06", dueLabel: "Nov 6", desc: "Mid-semester critique on adaptive desk console." },
      { title: "Multimodal Feedback Prototype", due: "2026-11-20", dueLabel: "Nov 20", desc: "Audio-visual-haptic alert hierarchy prototype." },
    ],
  };

  const earlierAssignments: SimAssignment[] = [];
  for (const c of courses) {
    earlierAssignmentTemplates[c.id].forEach((tpl, idx) => {
      earlierAssignments.push({
        id: `demo_assign_${c.id.toLowerCase().replace(/[^a-z0-9]/g, "")}_past_${idx + 1}`,
        courseId: c.id,
        title: tpl.title,
        description: tpl.desc,
        dueDate: tpl.due,
        dueLabel: tpl.dueLabel,
        progress: 100,
        status: "graded",
        weight: 0.08,
        points: 100,
        featured: false,
        isDemo: true,
      });
    });
  }

  const assignments: SimAssignment[] = [...featuredAssignments, ...earlierAssignments]; // 10 + 30 = 40

  // --- 2. STUDENT TASKS (25 tasks linked to featured assignments) ---
  const tasks = [
    { id: "demo_task_cs304_1", courseId: "CS-304", assignmentId: "demo_assign_cs304_1", title: "Trace MESI BusRdX state transitions", status: "pending" as const, priority: "high" as const, dueDate: "2026-11-29" },
    { id: "demo_task_cs304_2", courseId: "CS-304", assignmentId: "demo_assign_cs304_1", title: "Solve 4 false-sharing cache line problems", status: "completed" as const, priority: "medium" as const, dueDate: "2026-11-28" },
    { id: "demo_task_cs304_3", courseId: "CS-304", assignmentId: "demo_assign_cs304_2", title: "Implement EX/MEM hazard detection unit", status: "pending" as const, priority: "high" as const, dueDate: "2026-12-01" },
    { id: "demo_task_cs304_4", courseId: "CS-304", assignmentId: "demo_assign_cs304_2", title: "Benchmark 2-bit saturating branch predictor", status: "pending" as const, priority: "medium" as const, dueDate: "2026-12-02" },
    { id: "demo_task_cs304_5", courseId: "CS-304", title: "Review TLB & virtual page table notes", status: "pending" as const, priority: "low" as const, dueDate: "2026-12-11" },

    { id: "demo_task_math240_1", courseId: "MATH-240", assignmentId: "demo_assign_math240_1", title: "Double-check multiplicity proof Q4", status: "completed" as const, priority: "medium" as const, dueDate: "2026-12-01" },
    { id: "demo_task_math240_2", courseId: "MATH-240", assignmentId: "demo_assign_math240_2", title: "Compute top-k singular values for image grid", status: "pending" as const, priority: "high" as const, dueDate: "2026-12-05" },
    { id: "demo_task_math240_3", courseId: "MATH-240", assignmentId: "demo_assign_math240_2", title: "Plot singular value energy curve", status: "completed" as const, priority: "medium" as const, dueDate: "2026-12-03" },
    { id: "demo_task_math240_4", courseId: "MATH-240", title: "Memorize Spectral Theorem hypotheses", status: "pending" as const, priority: "medium" as const, dueDate: "2026-12-12" },
    { id: "demo_task_math240_5", courseId: "MATH-240", title: "Work past final orthonormal basis problems", status: "pending" as const, priority: "low" as const, dueDate: "2026-12-13" },

    { id: "demo_task_phys210_1", courseId: "PHYS-210", assignmentId: "demo_assign_phys210_1", title: "Plot B(x) along Helmholtz coil axis", status: "pending" as const, priority: "high" as const, dueDate: "2026-12-02" },
    { id: "demo_task_phys210_2", courseId: "PHYS-210", assignmentId: "demo_assign_phys210_1", title: "Calculate Hall voltage error bars", status: "pending" as const, priority: "high" as const, dueDate: "2026-12-03" },
    { id: "demo_task_phys210_3", courseId: "PHYS-210", assignmentId: "demo_assign_phys210_2", title: "Derive RLC resonance frequency & bandwidth", status: "pending" as const, priority: "medium" as const, dueDate: "2026-12-06" },
    { id: "demo_task_phys210_4", courseId: "PHYS-210", assignmentId: "demo_assign_phys210_2", title: "Draw complex impedance phasor plot", status: "pending" as const, priority: "medium" as const, dueDate: "2026-12-07" },
    { id: "demo_task_phys210_5", courseId: "PHYS-210", title: "Rework differential Gauss & Faraday sheet", status: "pending" as const, priority: "high" as const, dueDate: "2026-12-14" },

    { id: "demo_task_eng205_1", courseId: "ENG-205", assignmentId: "demo_assign_eng205_1", title: "Finalize IEEE citations & bibliography", status: "completed" as const, priority: "medium" as const, dueDate: "2026-12-03" },
    { id: "demo_task_eng205_2", courseId: "ENG-205", assignmentId: "demo_assign_eng205_1", title: "Proofread abstract & executive metrics", status: "pending" as const, priority: "high" as const, dueDate: "2026-12-04" },
    { id: "demo_task_eng205_3", courseId: "ENG-205", assignmentId: "demo_assign_eng205_2", title: "Convert essay outline into 12 slides", status: "pending" as const, priority: "high" as const, dueDate: "2026-12-08" },
    { id: "demo_task_eng205_4", courseId: "ENG-205", assignmentId: "demo_assign_eng205_2", title: "Time 7-minute rehearsal with speaker notes", status: "pending" as const, priority: "medium" as const, dueDate: "2026-12-09" },
    { id: "demo_task_eng205_5", courseId: "ENG-205", title: "Archive peer workshop feedback memo", status: "completed" as const, priority: "low" as const, dueDate: "2026-11-26" },

    { id: "demo_task_des310_1", courseId: "DES-310", assignmentId: "demo_assign_des310_1", title: "Test high-contrast tactile dial labels", status: "pending" as const, priority: "high" as const, dueDate: "2026-12-06" },
    { id: "demo_task_des310_2", courseId: "DES-310", assignmentId: "demo_assign_des310_1", title: "Export NVDA screen reader audit transcript", status: "completed" as const, priority: "medium" as const, dueDate: "2026-12-04" },
    { id: "demo_task_des310_3", courseId: "DES-310", assignmentId: "demo_assign_des310_2", title: "Compile 4 semester accessibility case studies", status: "pending" as const, priority: "high" as const, dueDate: "2026-12-12" },
    { id: "demo_task_des310_4", courseId: "DES-310", assignmentId: "demo_assign_des310_2", title: "Annotate WCAG 2.2 focus-ring specs", status: "pending" as const, priority: "medium" as const, dueDate: "2026-12-14" },
    { id: "demo_task_des310_5", courseId: "DES-310", title: "Prepare 10-minute studio jury walkthrough", status: "pending" as const, priority: "medium" as const, dueDate: "2026-12-17" },
  ];

  // --- 3. EXAMS & QUIZZES (5 exact Final Exams + 10 midterms/quizzes = 15 total) ---
  const exams: SimExam[] = [
    { id: "demo_exam_final_cs304", courseId: "CS-304", title: "Computer Architecture Final Exam", kind: "final", date: "2026-12-14", dateLabel: "Dec 14", time: "9:00 AM", location: "Technology 204", weight: 30, preparation: 65, isDemo: true },
    { id: "demo_exam_final_math240", courseId: "MATH-240", title: "Linear Algebra Final Exam", kind: "final", date: "2026-12-15", dateLabel: "Dec 15", time: "11:00 AM", location: "Science 108", weight: 25, preparation: 80, isDemo: true },
    { id: "demo_exam_final_phys210", courseId: "PHYS-210", title: "Electromagnetism Final Exam", kind: "final", date: "2026-12-16", dateLabel: "Dec 16", time: "9:00 AM", location: "Science Lab 310", weight: 30, preparation: 40, isDemo: true },
    { id: "demo_exam_final_eng205", courseId: "ENG-205", title: "Technical Writing Final Exam", kind: "final", date: "2026-12-17", dateLabel: "Dec 17", time: "1:00 PM", location: "Humanities 105", weight: 20, preparation: 85, isDemo: true },
    { id: "demo_exam_final_des310", courseId: "DES-310", title: "Universal Design Review", kind: "final", date: "2026-12-18", dateLabel: "Dec 18", time: "10:00 AM", location: "Design Studio 401", weight: 25, preparation: 55, isDemo: true },

    // 10 Midterms & Quizzes
    { id: "demo_exam_mid_cs304", courseId: "CS-304", title: "Computer Architecture Midterm", kind: "midterm", date: "2026-10-19", dateLabel: "Oct 19", time: "9:00 AM", location: "Technology 204", weight: 20, preparation: 100, isDemo: true },
    { id: "demo_exam_quiz_cs304", courseId: "CS-304", title: "Cache Coherence Quiz", kind: "quiz", date: "2026-11-30", dateLabel: "Nov 30", time: "9:00 AM", location: "Technology 204", weight: 10, preparation: 75, isDemo: true },
    { id: "demo_exam_mid_math240", courseId: "MATH-240", title: "Linear Algebra Midterm", kind: "midterm", date: "2026-10-21", dateLabel: "Oct 21", time: "11:00 AM", location: "Science 108", weight: 20, preparation: 100, isDemo: true },
    { id: "demo_exam_quiz_math240", courseId: "MATH-240", title: "Subspaces & Rank Quiz", kind: "quiz", date: "2026-09-30", dateLabel: "Sep 30", time: "11:00 AM", location: "Science 108", weight: 8, preparation: 100, isDemo: true },
    { id: "demo_exam_mid_phys210", courseId: "PHYS-210", title: "Electromagnetism Midterm", kind: "midterm", date: "2026-10-20", dateLabel: "Oct 20", time: "9:30 AM", location: "Science Lab 310", weight: 20, preparation: 100, isDemo: true },
    { id: "demo_exam_quiz_phys210", courseId: "PHYS-210", title: "Electric Fields Quiz", kind: "quiz", date: "2026-10-08", dateLabel: "Oct 8", time: "9:30 AM", location: "Science Lab 310", weight: 8, preparation: 100, isDemo: true },
    { id: "demo_exam_mid_eng205", courseId: "ENG-205", title: "Technical Editing Exam", kind: "midterm", date: "2026-10-22", dateLabel: "Oct 22", time: "1:00 PM", location: "Humanities 105", weight: 15, preparation: 100, isDemo: true },
    { id: "demo_exam_quiz_eng205", courseId: "ENG-205", title: "Citation & Rhetoric Check", kind: "quiz", date: "2026-10-01", dateLabel: "Oct 1", time: "1:00 PM", location: "Humanities 105", weight: 5, preparation: 100, isDemo: true },
    { id: "demo_exam_mid_des310", courseId: "DES-310", title: "Accessibility Standards Jury", kind: "midterm", date: "2026-10-23", dateLabel: "Oct 23", time: "10:00 AM", location: "Design Studio 401", weight: 20, preparation: 100, isDemo: true },
    { id: "demo_exam_quiz_des310", courseId: "DES-310", title: "WCAG 2.2 Evaluation Quiz", kind: "quiz", date: "2026-10-02", dateLabel: "Oct 2", time: "10:00 AM", location: "Design Studio 401", weight: 10, preparation: 100, isDemo: true },
  ];

  // --- 4. GRADEBOOK RECORDS (10 exact featured + 35 additional = 45 total) ---
  const featuredGrades: SimGradeRecord[] = [
    { id: "demo_grade_1", courseId: "CS-304", title: "Processor Architecture Quiz", category: "Quiz", score: 18, maxScore: 20, percentage: 90, status: "Published", gradedAt: "2026-10-18", featured: true, isDemo: true },
    { id: "demo_grade_2", courseId: "CS-304", title: "Pipelining Laboratory", category: "Lab", score: 92, maxScore: 100, percentage: 92, status: "Published", gradedAt: "2026-11-02", featured: true, isDemo: true },
    { id: "demo_grade_3", courseId: "MATH-240", title: "Matrix Operations", category: "Homework", score: 48, maxScore: 50, percentage: 96, status: "Published", gradedAt: "2026-10-09", featured: true, isDemo: true },
    { id: "demo_grade_4", courseId: "MATH-240", title: "Linear Algebra Midterm", category: "Exam", score: 94, maxScore: 100, percentage: 94, status: "Published", gradedAt: "2026-10-24", featured: true, isDemo: true },
    { id: "demo_grade_5", courseId: "PHYS-210", title: "Electric Fields Quiz", category: "Quiz", score: 16, maxScore: 20, percentage: 80, status: "Published", gradedAt: "2026-10-10", featured: true, isDemo: true },
    { id: "demo_grade_6", courseId: "PHYS-210", title: "Electromagnetism Midterm", category: "Exam", score: 84, maxScore: 100, percentage: 84, status: "Published", gradedAt: "2026-10-25", featured: true, isDemo: true },
    { id: "demo_grade_7", courseId: "ENG-205", title: "Research Proposal", category: "Paper", score: 48, maxScore: 50, percentage: 96, status: "Published", gradedAt: "2026-10-11", featured: true, isDemo: true },
    { id: "demo_grade_8", courseId: "ENG-205", title: "Technical Documentation", category: "Project", score: 96, maxScore: 100, percentage: 96, status: "Published", gradedAt: "2026-11-09", featured: true, isDemo: true },
    { id: "demo_grade_9", courseId: "DES-310", title: "Accessibility Analysis", category: "Lab", score: 92, maxScore: 100, percentage: 92, status: "Published", gradedAt: "2026-10-12", featured: true, isDemo: true },
    { id: "demo_grade_10", courseId: "DES-310", title: "Design Concept Review", category: "Critique", score: 90, maxScore: 100, percentage: 90, status: "Published", gradedAt: "2026-11-08", featured: true, isDemo: true },
  ];

  // 35 additional published records (7 per course) calibrated to match each course average
  const extraGradesSpec: Record<string, Array<[string, string, number, number, string]>> = {
    "CS-304": [
      ["RISC-V Assembly Lab", "Lab", 88, 100, "2026-09-14"],
      ["ALU & Datapath Design", "Lab", 86, 100, "2026-09-28"],
      ["Single-Cycle Control Lab", "Lab", 85, 100, "2026-10-12"],
      ["Computer Architecture Midterm", "Exam", 86, 100, "2026-10-22"],
      ["Set-Associative Cache Trace", "Lab", 89, 100, "2026-11-16"],
      ["Instruction Decoding Check", "Quiz", 17, 20, "2026-09-18"],
      ["Branch Target Buffer Drill", "Quiz", 18, 20, "2026-11-20"],
    ],
    "MATH-240": [
      ["Gaussian Elimination Set", "Homework", 47, 50, "2026-09-12"],
      ["Vector Space Basis Proofs", "Homework", 46, 50, "2026-09-26"],
      ["Subspaces & Rank Quiz", "Quiz", 19, 20, "2026-10-02"],
      ["Determinants & Cofactors", "Homework", 47, 50, "2026-10-23"],
      ["Orthogonal Projections Lab", "Lab", 94, 100, "2026-11-07"],
      ["Inner Product Spaces Set", "Homework", 47, 50, "2026-11-21"],
      ["Eigenvalues Warmup Quiz", "Quiz", 19, 20, "2026-11-25"],
    ],
    "PHYS-210": [
      ["Coulomb Vector Integration", "Homework", 40, 50, "2026-09-13"],
      ["Gauss Law Symmetry Lab", "Lab", 82, 100, "2026-09-27"],
      ["Dielectric Capacitor Bench", "Lab", 84, 100, "2026-10-25"],
      ["DC Kirchhoff Network Lab", "Lab", 80, 100, "2026-11-08"],
      ["Faraday Induction Experiment", "Lab", 83, 100, "2026-11-22"],
      ["Flux Integral Problem Set", "Homework", 41, 50, "2026-09-20"],
      ["Biot-Savart Quick Check", "Quiz", 16, 20, "2026-11-14"],
    ],
    "ENG-205": [
      ["Audience Persona Brief", "Memo", 48, 50, "2026-09-12"],
      ["API Endpoint Spec Memo", "Memo", 49, 50, "2026-09-26"],
      ["Citation & Rhetoric Check", "Quiz", 19, 20, "2026-10-03"],
      ["Usability Audit Report", "Report", 95, 100, "2026-10-25"],
      ["Technical Editing Exam", "Exam", 96, 100, "2026-10-26"],
      ["Peer Editing Workshop II", "Workshop", 48, 50, "2026-11-22"],
      ["Style & Clarity Diagnostic", "Quiz", 19, 20, "2026-09-04"],
    ],
    "DES-310": [
      ["7 Principles Field Audit", "Audit", 90, 100, "2026-09-14"],
      ["Color Contrast & Type Lab", "Lab", 94, 100, "2026-09-28"],
      ["WCAG 2.2 Evaluation Quiz", "Quiz", 18, 20, "2026-10-04"],
      ["Tactile Control Study", "Studio", 91, 100, "2026-10-26"],
      ["Accessibility Standards Jury", "Exam", 89, 100, "2026-10-27"],
      ["Multimodal Feedback Prototype", "Studio", 92, 100, "2026-11-23"],
      ["Inclusive Persona Critique", "Workshop", 46, 50, "2026-09-07"],
    ],
  };

  const extraGrades: SimGradeRecord[] = [];
  let gIdx = 11;
  for (const [cid, rows] of Object.entries(extraGradesSpec)) {
    for (const [title, cat, sc, max, dt] of rows) {
      extraGrades.push({
        id: `demo_grade_${gIdx++}`,
        courseId: cid,
        title,
        category: cat,
        score: sc,
        maxScore: max,
        percentage: Math.round((sc / max) * 100),
        status: "Published",
        gradedAt: dt,
        featured: false,
        isDemo: true,
      });
    }
  }
  const gradeRecords: SimGradeRecord[] = [...featuredGrades, ...extraGrades]; // 10 + 35 = 45

  // --- 5. PLANNER TIMELINE (Weeks 1-17) & CALENDAR EVENTS (85 total) ---
  const plannerWeeks: SimPlannerWeek[] = [
    { week: 1, dateRange: "Aug 24 – Aug 28", phase: "Orientation & course introductions", summary: "Course syllabi, lab safety, RISC-V toolchain & Linear Algebra warmup.", focusCourses: ["CS-304", "MATH-240", "PHYS-210", "ENG-205", "DES-310"], milestones: ["Confirm 15-credit Fall 2026 schedule", "Setup RISC-V simulator environment"], isDemo: true },
    { week: 2, dateRange: "Aug 31 – Sep 4", phase: "Orientation & course introductions", summary: "Diagnostic quizzes and studio persona critiques.", focusCourses: ["ENG-205", "DES-310"], milestones: ["Style & Clarity Diagnostic", "Inclusive Persona Critique"], isDemo: true },
    { week: 3, dateRange: "Sep 7 – Sep 11", phase: "Fundamental concepts", summary: "Assembly foundations, Gaussian elimination, Coulomb vector fields.", focusCourses: ["CS-304", "MATH-240", "PHYS-210"], milestones: ["RISC-V Assembly Lab", "Gaussian Elimination Set"], isDemo: true },
    { week: 4, dateRange: "Sep 14 – Sep 18", phase: "Fundamental concepts", summary: "Instruction encoding, flux integrals, audience specs.", focusCourses: ["CS-304", "PHYS-210", "ENG-205"], milestones: ["Instruction Decoding Check", "Flux Integral Problem Set"], isDemo: true },
    { week: 5, dateRange: "Sep 21 – Sep 25", phase: "Fundamental concepts", summary: "ALU & datapath, basis proofs, Gauss symmetry, WCAG color tokens.", focusCourses: ["CS-304", "MATH-240", "DES-310"], milestones: ["ALU & Datapath Design", "Color Contrast & Type Lab"], isDemo: true },
    { week: 6, dateRange: "Sep 28 – Oct 2", phase: "Assignments & labs", summary: "Subspaces quiz, rhetoric check, WCAG evaluation quiz.", focusCourses: ["MATH-240", "ENG-205", "DES-310"], milestones: ["Subspaces & Rank Quiz", "WCAG 2.2 Evaluation Quiz"], isDemo: true },
    { week: 7, dateRange: "Oct 5 – Oct 9", phase: "Assignments & labs", summary: "Single-cycle control, matrix operations, electric fields, accessibility audit.", focusCourses: ["CS-304", "MATH-240", "PHYS-210", "DES-310"], milestones: ["Electric Fields Quiz", "Research Proposal"], isDemo: true },
    { week: 8, dateRange: "Oct 12 – Oct 23", phase: "Midterm exams", summary: "Midterm examination block across Computer Architecture, Linear Algebra & Electromagnetism.", focusCourses: ["CS-304", "MATH-240", "PHYS-210"], milestones: ["CS-304 Midterm (Oct 19)", "PHYS-210 Midterm (Oct 20)", "MATH-240 Midterm (Oct 21)"], isDemo: true },
    { week: 9, dateRange: "Oct 26 – Oct 30", phase: "Midterm exams", summary: "Pipelining verification, usability audit & tactile jury.", focusCourses: ["CS-304", "ENG-205", "DES-310"], milestones: ["Pipelining Laboratory", "Technical Editing Exam"], isDemo: true },
    { week: 10, dateRange: "Nov 2 – Nov 6", phase: "Advanced coursework", summary: "Gram-Schmidt orthogonalization, Kirchhoff networks, technical documentation.", focusCourses: ["MATH-240", "PHYS-210", "ENG-205"], milestones: ["Orthogonal Projections Lab", "Technical Documentation"], isDemo: true },
    { week: 11, dateRange: "Nov 9 – Nov 13", phase: "Advanced coursework", summary: "Set-associative caches & Biot-Savart magnetic field modeling.", focusCourses: ["CS-304", "PHYS-210"], milestones: ["Set-Associative Cache Trace", "Biot-Savart Quick Check"], isDemo: true },
    { week: 12, dateRange: "Nov 16 – Nov 20", phase: "Advanced coursework", summary: "Inner product spaces, Faraday induction, multimodal feedback prototype.", focusCourses: ["MATH-240", "PHYS-210", "DES-310"], milestones: ["Faraday Induction Experiment", "Multimodal Feedback Prototype"], isDemo: true },
    { week: 13, dateRange: "Nov 23 – Nov 27", phase: "Research & final projects", summary: "Thanksgiving break study sprint & capstone drafting.", focusCourses: ["CS-304", "ENG-205", "DES-310"], milestones: ["Eigenvalues Warmup Quiz", "Cache Coherence prep"], isDemo: true },
    { week: 14, dateRange: "Nov 30 – Dec 4", phase: "Research & final projects", summary: "Cache Coherence Quiz, Eigenvector Worksheet, CPU Simulator Build, Magnetic Field Lab.", focusCourses: ["CS-304", "MATH-240", "PHYS-210"], milestones: ["Cache Coherence Quiz (Nov 30)", "CPU Simulator Build (Dec 3)", "Magnetic Field Lab (Dec 4)"], isDemo: true },
    { week: 15, dateRange: "Dec 5 – Dec 9", phase: "Final exam preparation", summary: "Technical Research Essay, Matrix Transformation Project, Circuit Analysis Report & Accessible Design.", focusCourses: ["ENG-205", "MATH-240", "PHYS-210", "DES-310"], milestones: ["Technical Research Essay (Dec 5)", "Matrix Transformation Project (Dec 7)", "Circuit Analysis Report (Dec 8)"], isDemo: true },
    { week: 16, dateRange: "Dec 10 – Dec 13", phase: "Final exam preparation", summary: "Research Presentation & intensive finals study guide review.", focusCourses: ["ENG-205", "CS-304", "PHYS-210"], milestones: ["Research Presentation (Dec 10)", "Electromagnetism formula review"], isDemo: true },
    { week: 17, dateRange: "Dec 14 – Dec 18", phase: "Final examinations & semester completion", summary: "Final exams Mon–Fri + Universal Design Portfolio submission.", focusCourses: ["CS-304", "MATH-240", "PHYS-210", "ENG-205", "DES-310"], milestones: ["CS-304 Final (Dec 14)", "MATH-240 Final (Dec 15)", "PHYS-210 Final (Dec 16)", "ENG-205 Final (Dec 17)", "DES-310 Review (Dec 18)"], isDemo: true },
  ];

  const calendarEvents: SimCalendarEvent[] = [];
  // 60 class meetings (covering Nov 9 – Dec 11 across 6 weeks + 10 assignments + 5 finals + 10 study sessions = 85 total)
  const classWeeks = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"];
  let ceIdx = 1;
  const addDaysIso = (iso: string, offset: number) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  for (const monIso of classWeeks) {
    // CS-304 Mon, Wed
    for (const off of [0, 2]) {
      calendarEvents.push({ id: `demo_cal_${ceIdx++}`, courseId: "CS-304", title: "CS-304 Computer Architecture Lecture", category: "class", date: addDaysIso(monIso, off), startTime: "09:00", endTime: "10:15", location: "Technology 204", source: "demo_semester", readOnly: true, isDemo: true });
    }
    // MATH-240 Mon, Wed
    for (const off of [0, 2]) {
      calendarEvents.push({ id: `demo_cal_${ceIdx++}`, courseId: "MATH-240", title: "MATH-240 Linear Algebra Lecture", category: "class", date: addDaysIso(monIso, off), startTime: "11:00", endTime: "12:15", location: "Science 108", source: "demo_semester", readOnly: true, isDemo: true });
    }
    // PHYS-210 Tue, Thu
    for (const off of [1, 3]) {
      calendarEvents.push({ id: `demo_cal_${ceIdx++}`, courseId: "PHYS-210", title: "PHYS-210 Electromagnetism Lecture", category: "class", date: addDaysIso(monIso, off), startTime: "09:30", endTime: "10:45", location: "Science Lab 310", source: "demo_semester", readOnly: true, isDemo: true });
    }
    // ENG-205 Tue, Thu
    for (const off of [1, 3]) {
      calendarEvents.push({ id: `demo_cal_${ceIdx++}`, courseId: "ENG-205", title: "ENG-205 Technical Writing Seminar", category: "class", date: addDaysIso(monIso, off), startTime: "13:00", endTime: "14:15", location: "Humanities 105", source: "demo_semester", readOnly: true, isDemo: true });
    }
    // DES-310 Fri (two blocks or studio lecture = 1 per week -> 9*6=54, plus week of Oct 26 (6 events) = 60? Let's add 1 more week (Oct 26) for 54 + 9 = 63, no: 9 meetings/week * 6 weeks = 54; let's add 6 class meetings from Oct 26 Mon-Thu (without Friday) or Dec 14 review sessions -> let's use Dec 14-18 prep review classes!)
    calendarEvents.push({ id: `demo_cal_${ceIdx++}`, courseId: "DES-310", title: "DES-310 Universal Design Studio", category: "class", date: addDaysIso(monIso, 4), startTime: "10:00", endTime: "12:30", location: "Design Studio 401", source: "demo_semester", readOnly: true, isDemo: true });
  }
  // Wait: 6 weeks * 9 sessions = 54. Add 6 earlier class meetings (week of Oct 26: Mon CS, Mon MATH, Tue PHYS, Tue ENG, Wed CS, Fri DES) = 60 class meetings!
  const oct26 = "2026-10-26";
  calendarEvents.push(
    { id: `demo_cal_${ceIdx++}`, courseId: "CS-304", title: "CS-304 Computer Architecture Lecture", category: "class", date: oct26, startTime: "09:00", endTime: "10:15", location: "Technology 204", source: "demo_semester", readOnly: true, isDemo: true },
    { id: `demo_cal_${ceIdx++}`, courseId: "MATH-240", title: "MATH-240 Linear Algebra Lecture", category: "class", date: oct26, startTime: "11:00", endTime: "12:15", location: "Science 108", source: "demo_semester", readOnly: true, isDemo: true },
    { id: `demo_cal_${ceIdx++}`, courseId: "PHYS-210", title: "PHYS-210 Electromagnetism Lecture", category: "class", date: addDaysIso(oct26, 1), startTime: "09:30", endTime: "10:45", location: "Science Lab 310", source: "demo_semester", readOnly: true, isDemo: true },
    { id: `demo_cal_${ceIdx++}`, courseId: "ENG-205", title: "ENG-205 Technical Writing Seminar", category: "class", date: addDaysIso(oct26, 1), startTime: "13:00", endTime: "14:15", location: "Humanities 105", source: "demo_semester", readOnly: true, isDemo: true },
    { id: `demo_cal_${ceIdx++}`, courseId: "CS-304", title: "CS-304 Pipeline Lab Section", category: "class", date: addDaysIso(oct26, 2), startTime: "09:00", endTime: "10:15", location: "Technology 204", source: "demo_semester", readOnly: true, isDemo: true },
    { id: `demo_cal_${ceIdx++}`, courseId: "DES-310", title: "DES-310 Universal Design Studio", category: "class", date: addDaysIso(oct26, 4), startTime: "10:00", endTime: "12:30", location: "Design Studio 401", source: "demo_semester", readOnly: true, isDemo: true }
  );

  // 10 featured assignment deadlines
  for (const a of featuredAssignments) {
    calendarEvents.push({
      id: `demo_cal_${ceIdx++}`,
      courseId: a.courseId,
      title: `Due: ${a.title}`,
      category: "assignment",
      date: a.dueDate,
      startTime: "23:59",
      endTime: "23:59",
      location: "Canvas / SUT Portal",
      source: "demo_semester",
      readOnly: true,
      isDemo: true,
    });
  }

  // 5 final exam events
  for (const ex of exams.slice(0, 5)) {
    const startHr = ex.time.includes("9:00") ? "09:00" : ex.time.includes("11:00") ? "11:00" : ex.time.includes("1:00") ? "13:00" : "10:00";
    const endHr = ex.time.includes("9:00") ? "11:00" : ex.time.includes("11:00") ? "13:00" : ex.time.includes("1:00") ? "15:00" : "12:30";
    calendarEvents.push({
      id: `demo_cal_${ceIdx++}`,
      courseId: ex.courseId,
      title: ex.title,
      category: "exam",
      date: ex.date,
      startTime: startHr,
      endTime: endHr,
      location: ex.location,
      source: "demo_semester",
      readOnly: true,
      isDemo: true,
    });
  }

  // 10 planned study sessions -> 60 + 10 + 5 + 10 = 85 total calendar events!
  const studyBlocks: Array<[string, string, string, string, string]> = [
    ["CS-304", "Cache Coherence Quiz Sprint", "2026-11-29", "16:00", "17:30"],
    ["CS-304", "RISC-V Pipeline Hazard Debugging", "2026-12-01", "18:00", "19:30"],
    ["MATH-240", "SVD Image Compression Coding Block", "2026-12-04", "15:00", "16:30"],
    ["PHYS-210", "Helmholtz Coil Data Fit Session", "2026-12-02", "17:00", "18:30"],
    ["PHYS-210", "Maxwell Equations Deep Review", "2026-12-12", "14:00", "16:00"],
    ["PHYS-210", "RLC Impedance Phasor Drill", "2026-12-06", "16:00", "17:30"],
    ["ENG-205", "Technical Essay Final Polish", "2026-12-04", "19:00", "20:15"],
    ["ENG-205", "Slide Deck Rehearsal Block", "2026-12-09", "17:30", "18:30"],
    ["DES-310", "Multimeter Accessibility CAD Audit", "2026-12-07", "15:00", "16:45"],
    ["DES-310", "Portfolio Case Studies Review", "2026-12-14", "14:30", "16:30"],
  ];
  for (const [cid, title, dt, st, et] of studyBlocks) {
    calendarEvents.push({
      id: `demo_cal_${ceIdx++}`,
      courseId: cid,
      title,
      category: "study",
      date: dt,
      startTime: st,
      endTime: et,
      location: "SUT Engineering Library",
      source: "demo_semester",
      readOnly: false,
      isDemo: true,
    });
  }

  // --- 6. 30 LECTURE NOTES (6 per course) & 25 RESEARCH SOURCES (5 per course) -> 40 KB DOCUMENTS ---
  const lectureTopics: Record<string, Array<[string, string]>> = {
    "CS-304": [
      ["Lecture 01: ISA & RISC-V Encoding", "Fixed-length 32-bit instructions, R/I/S/B/J formats, and sign extension."],
      ["Lecture 03: Five-Stage Pipelining", "IF, ID, EX, MEM, WB stages, structural/data/control hazards, and CPI impact."],
      ["Lecture 05: Dynamic Branch Prediction", "Branch History Table, 2-bit saturating counters, BTB, and gshare indexing."],
      ["Lecture 07: Set-Associative Caches", "Tag/index/offset decomposition, compulsory/capacity/conflict misses, write-back policies."],
      ["Lecture 09: Cache Coherence (MSI & MESI)", "Snooping broadcast bus, invalidation vs update protocols, Exclusive clean optimization, false sharing."],
      ["Lecture 11: Virtual Memory & TLBs", "Multi-level page tables, virtually-indexed physically-tagged L1 caches, page fault traps."],
    ],
    "MATH-240": [
      ["Lecture 02: Vector Spaces & Nullspace", "Subspace closure axioms, column space C(A), nullspace N(A), and rank-nullity theorem."],
      ["Lecture 04: LU & Matrix Inverse Geometry", "Pivot decomposition A = LU, permutation matrices, and computational complexity O(n^3)."],
      ["Lecture 06: Determinants & Cofactor Expansion", "Multilinear alternating forms, det(AB) = det(A)det(B), and Jacobian volume factors."],
      ["Lecture 08: Orthogonality & Least Squares", "Orthogonal complements, projection matrix P = A(A^T A)^(-1) A^T, normal equations."],
      ["Lecture 10: Eigenvalues & Diagonalization", "Characteristic polynomial det(A - lambda I) = 0, algebraic vs geometric multiplicity, A = S Lambda S^(-1)."],
      ["Lecture 12: Spectral Theorem & SVD", "Real symmetric matrices have orthogonal eigenvectors; A = U Sigma V^T for image compression & PCA."],
    ],
    "PHYS-210": [
      ["Lecture 02: Electrostatics & Gauss's Law", "Electric flux integral, differential divergence div(E) = rho / eps_0, conducting shields."],
      ["Lecture 04: Electric Potential & Capacitance", "Conservative E = -grad(V), boundary-value energy density u_E = 1/2 eps_0 E^2."],
      ["Lecture 06: Magnetostatics & Biot-Savart", "Lorentz force F = q(v x B), Helmholtz coil axis profile, Ampere's circuital law."],
      ["Lecture 08: Faraday Induction & Lenz's Law", "Motional EMF, curl(E) = -dB/dt, mutual inductance M and transformer coupling."],
      ["Lecture 10: Driven RLC Circuits & Phasors", "Complex impedance Z_L = j w L, Z_C = 1/(j w C), resonant frequency omega_0 = 1/sqrt(LC), Q factor."],
      ["Lecture 12: Maxwell's Equations & Waves", "Displacement current mu_0 eps_0 dE/dt, wave speed c = 1/sqrt(mu_0 eps_0), Poynting vector S = (1/mu_0)(E x B)."],
    ],
    "ENG-205": [
      ["Lecture 01: Audience-First Technical Writing", "Mapping primary, secondary, and gatekeeper readers before drafting architecture specs."],
      ["Lecture 04: Proposal Framing & Evidence", "Problem statements, constraints, quantified baselines, and structured risk tables."],
      ["Lecture 06: API & Systems Documentation", "Contract-first schemas, error taxonomies, runnable examples, and ADR decision records."],
      ["Lecture 08: Plain Language & Sentence Clarity", "Subject-verb proximity, eliminating nominalizations, parallel bullet hierarchy."],
      ["Lecture 10: Data Visualization Integrity", "Direct labeling, zero chartjunk, honest axes, and figure captions that state the takeaway."],
      ["Lecture 12: Technical Presentations & Narrative", "1-insight-per-slide pacing, executive summary hooks, and handling Q&A objections."],
    ],
    "DES-310": [
      ["Lecture 02: Seven Principles of Universal Design", "Equitable use, flexibility, simple intuitive feedback, perceptible information, tolerance for error."],
      ["Lecture 04: WCAG 2.2 & Digital Accessibility", "Perceivable/Operable/Understandable/Robust conformance, 4.5:1 text contrast, keyboard focus."],
      ["Lecture 06: Screen Reader & ARIA Semantics", "Landmark regions, aria-live announcements, roving tabindex, and accessible names."],
      ["Lecture 08: Ergonomics & Tactile Controls", "Switch-activation force, physical detents, Braille/raised embossing, low-dexterity grip geometry."],
      ["Lecture 10: Cognitive Load & Calm UI", "Progressive disclosure, consistent spatial anchors, reducing sensory overload."],
      ["Lecture 12: Usability Testing with Diverse Users", "Think-aloud protocols, assistive tech task completion metrics, severity triage."],
    ],
  };

  const notes: any[] = [];
  let nIdx = 1;
  for (const c of courses) {
    lectureTopics[c.id].forEach(([title, body], i) => {
      notes.push({
        id: `demo_note_${nIdx++}`,
        workspaceId: "default",
        courseId: c.id,
        title: `${c.code} ${title}`,
        content: `# ${c.code} — ${title}\n\nInstructor: ${c.instructor} | ${c.location}\n\n## Key Takeaways\n${body}\n\n## Review Action\nCross-reference with ${c.code} finals study guide and flashcards.`,
        format: "markdown",
        tags: [c.code.toLowerCase(), "lecture-note", c.category.toLowerCase()],
        createdAt: FALL_2026_BASE_TS - (40 - i * 5) * 86400000,
        updatedAt: FALL_2026_BASE_TS - (12 - i * 2) * 86400000,
        isDemo: true,
      });
    });
  } // Total = 30 notes!

  const researchSources: SimResearchSource[] = [
    // CS-304 (5)
    { id: "demo_src_1", courseId: "CS-304", title: "A Case for Hardware Cache Coherence in Multicore Chips", authors: "M. Hill, D. Sorin", venue: "IEEE Computer", year: 2023, summary: "Evaluates snooping MESI overhead vs directory coherence scaling up to 64 cores.", tags: ["coherence", "mesi"] },
    { id: "demo_src_2", courseId: "CS-304", title: "Tage-SC-L Branch Predictors for Embedded RISC-V", authors: "A. Seznec", venue: "ISCA Proceedings", year: 2022, summary: "Tagged geometric history length branch prediction under tight SRAM budgets.", tags: ["branch-prediction", "risc-v"] },
    { id: "demo_src_3", courseId: "CS-304", title: "Eliminating False Sharing via Compiler Padding", authors: "R. Chen, K. Zhao", venue: "MICRO Workshop", year: 2024, summary: "Automated 64-byte cache-line alignment analysis for lock-free rings.", tags: ["false-sharing", "cache"] },
    { id: "demo_src_4", courseId: "CS-304", title: "Cycle-Accurate Pipelined Simulation Methodologies", authors: "T. Austin, S. Reinhardt", venue: "ASPLOS", year: 2021, summary: "Validation techniques for functional vs timing-first pipeline simulators.", tags: ["simulator", "pipeline"] },
    { id: "demo_src_5", courseId: "CS-304", title: "Virtual Memory TLB Shootdown Mitigation", authors: "J. Kumar", venue: "SOSP", year: 2024, summary: "Batched ASID invalidations reduce OS coherence interrupts by 34%.", tags: ["tlb", "virtual-memory"] },
    // MATH-240 (5)
    { id: "demo_src_6", courseId: "MATH-240", title: "Low-Rank SVD Approximation in Image Compression", authors: "G. Strang, L. Trefethen", venue: "SIAM Review", year: 2022, summary: "Eckart-Young-Mirsky optimality proof and Frobenius norm error bounds.", tags: ["svd", "compression"] },
    { id: "demo_src_7", courseId: "MATH-240", title: "Numerically Stable Modified Gram-Schmidt QR", authors: "N. Higham", venue: "Numerical Linear Algebra", year: 2023, summary: "Loss of orthogonality mitigation in floating-point matrix transforms.", tags: ["qr", "orthogonality"] },
    { id: "demo_src_8", courseId: "MATH-240", title: "Spectral Graph Partitioning with Laplacians", authors: "F. Chung", venue: "AMS Monograph", year: 2021, summary: "Fiedler vector second-smallest eigenvalue clustering applications.", tags: ["eigenvalues", "spectral"] },
    { id: "demo_src_9", courseId: "MATH-240", title: "Randomized SVD for Streaming Data Matrices", authors: "N. Halko, P. Martinsson", venue: "SIAM J. Sci. Comput.", year: 2023, summary: "Gaussian sketching subspaces match deterministic SVD within 1% error.", tags: ["svd", "randomized"] },
    { id: "demo_src_10", courseId: "MATH-240", title: "Condition Numbers in Least Squares Regression", authors: "E. Brooks", venue: "SUT Math Preprint", year: 2025, summary: "Why normal equations square kappa(A) compared to Householder QR.", tags: ["least-squares", "conditioning"] },
    // PHYS-210 (5)
    { id: "demo_src_11", courseId: "PHYS-210", title: "Precision Axial Field Mapping of Helmholtz Coils", authors: "M. Patel, H. Lin", venue: "Am. J. Physics", year: 2023, summary: "Higher-order uniformity error curves near d = R spacing.", tags: ["helmholtz", "magnetic-field"] },
    { id: "demo_src_12", courseId: "PHYS-210", title: "Phase-Sensitive RLC Resonance Spectroscopy", authors: "D. Griffiths", venue: "Rev. Sci. Instrum.", year: 2022, summary: "Extracting series parasitic resistance and Q-factor from phase zero-crossings.", tags: ["rlc", "circuits"] },
    { id: "demo_src_13", courseId: "PHYS-210", title: "Eddy Current Damping in Copper Cylinders", authors: "J. Jackson", venue: "Eur. J. Phys.", year: 2024, summary: "Terminal velocity scaling with magnetic dipole squared and resistivity.", tags: ["faraday", "induction"] },
    { id: "demo_src_14", courseId: "PHYS-210", title: "Finite-Difference Poisson Solvers for Capacitors", authors: "R. Feynman Lab Notes", venue: "Computational EM", year: 2021, summary: "Fringing field corrections beyond parallel-plate idealization.", tags: ["electrostatics", "capacitance"] },
    { id: "demo_src_15", courseId: "PHYS-210", title: "Hall Effect Sensor Calibration at Cryogenic Temps", authors: "S. Verma", venue: "IEEE Sensors", year: 2024, summary: "Compensating thermal offset drift in linear magnetic transducers.", tags: ["hall-probe", "calibration"] },
    // ENG-205 (5)
    { id: "demo_src_16", courseId: "ENG-205", title: "Local-First Software: Ownership & Offline Latency", authors: "M. Kleppmann et al.", venue: "Onward! ACM", year: 2023, summary: "Architecture patterns for resilient local SQLite sync and conflict avoidance.", tags: ["local-first", "architecture"] },
    { id: "demo_src_17", courseId: "ENG-205", title: "Cognitive Clarity in Engineering Decision Records", authors: "S. Morgan", venue: "IEEE Trans. Prof. Comm.", year: 2024, summary: "Structured ADRs cut onboarding time for sophomore engineering teams by 40%.", tags: ["documentation", "adr"] },
    { id: "demo_src_18", courseId: "ENG-205", title: "Rhetoric of Quantified System Benchmarks", authors: "E. Tufte, K. Anderson", venue: "Tech Comm Quarterly", year: 2022, summary: "Avoiding misleading percentile averages in technical research essays.", tags: ["benchmarks", "writing"] },
    { id: "demo_src_19", courseId: "ENG-205", title: "Plain-Language Guidelines for Complex APIs", authors: "C. Redish", venue: "ACM SIGDOC", year: 2023, summary: "Active verbs and scannable parameter tables improve developer task speed.", tags: ["api-docs", "clarity"] },
    { id: "demo_src_20", courseId: "ENG-205", title: "Slide Assertion-Evidence Method in STEM Talks", authors: "M. Alley", venue: "ASEE Proceedings", year: 2022, summary: "Sentence headlines paired with visual evidence outperform bullet-heavy decks.", tags: ["presentations", "assertion-evidence"] },
    // DES-310 (5)
    { id: "demo_src_21", courseId: "DES-310", title: "WCAG 2.2 Normative Criteria for Touch Targets", authors: "W3C WAI Working Group", venue: "W3C Standard", year: 2024, summary: "Minimum target size 24x24 CSS px and focus appearance guidelines.", tags: ["wcag", "accessibility"] },
    { id: "demo_src_22", courseId: "DES-310", title: "Tactile Multimeter Interfaces for Low-Vision Techs", authors: "M. Thompson, R. Nair", venue: "ASSETS ACM", year: 2025, summary: "Audible tone gradients + raised rotary notches reduce probe read errors.", tags: ["tactile", "assistive-tech"] },
    { id: "demo_src_23", courseId: "DES-310", title: "Accessible SVG Diagrams via ARIA & Sonification", authors: "C. Bennett", venue: "CHI ACM", year: 2024, summary: "Navigable DOM trees inside engineering plots for NVDA/VoiceOver users.", tags: ["screen-reader", "diagrams"] },
    { id: "demo_src_24", courseId: "DES-310", title: "Color-Blind Safe Scientific Palettes", authors: "B. Wong", venue: "Nature Methods", year: 2021, summary: "Deuteranopia-resilient palettes preserving luminance contrast.", tags: ["color-contrast", "palette"] },
    { id: "demo_src_25", courseId: "DES-310", title: "Ergonomics of Single-Handed Portable Lab Gear", authors: "K. Sato", venue: "Applied Ergonomics", year: 2023, summary: "Thumb sweep envelopes and weight balance for accessible field tools.", tags: ["ergonomics", "universal-design"] },
  ].map((s) => ({ ...s, isDemo: true as const }));

  // 40 Knowledge Base Documents (8 per course: 5 course notes/guides + 3 key research docs per course = 40!)
  const kbDocuments: Array<{
    id: string;
    name: string;
    sourceType: "course_note" | "local";
    mimeType: string;
    courseId: string;
    folder: string;
    tags: string[];
    summary: string;
    extractedText: string;
    updatedAt: number;
  }> = [];
  let docSeq = 1;
  for (const c of courses) {
    const courseNotes = notes.filter((n) => n.courseId === c.id).slice(0, 5);
    courseNotes.forEach((n) => {
      kbDocuments.push({
        id: `demo_doc_${docSeq++}`,
        name: `${n.title}.md`,
        sourceType: "course_note",
        mimeType: "text/markdown",
        courseId: c.id,
        folder: `${c.code} Lecture Notes`,
        tags: [...n.tags, "fall-2026"],
        summary: n.content.split("\n").find((l: string) => l && !l.startsWith("#")) || n.title,
        extractedText: n.content,
        updatedAt: n.updatedAt,
      });
    });
    const courseSources = researchSources.filter((s) => s.courseId === c.id).slice(0, 3);
    courseSources.forEach((s) => {
      kbDocuments.push({
        id: `demo_doc_${docSeq++}`,
        name: `${c.code} — ${s.title}.pdf`,
        sourceType: "local",
        mimeType: "application/pdf",
        courseId: c.id,
        folder: `${c.code} Research Sources`,
        tags: [...s.tags, c.code.toLowerCase(), "research"],
        summary: `${s.authors} (${s.year}, ${s.venue}): ${s.summary}`,
        extractedText: `# ${s.title}\nAuthors: ${s.authors}\nVenue: ${s.venue} (${s.year})\nCourse: ${c.code} — ${c.name}\n\n## Abstract & Summary\n${s.summary}\n\n## Relevance to Fall 2026 Coursework\nPrimary reference source indexed for ${c.code} assignments, exam preparation, and technical synthesis.`,
        updatedAt: FALL_2026_BASE_TS - docSeq * 3600000,
      });
    });
  } // 5 * (5 + 3) = 40 Knowledge Base documents!

  // --- 7. DIGITAL FLASHCARDS (5 decks * 30 cards = 150 flashcards) ---
  const flashcardSeedByCourse: Record<string, Array<[string, string, string]>> = {
    "CS-304": [
      ["MSI Protocol States", "Modified (dirty, exclusive), Shared (clean, multiple caches), Invalid (stale).", "3-letter snooping coherence"],
      ["MESI Extra State", "Exclusive (E): clean copy held only by this cache; silent upgrade to Modified without bus broadcast.", "Saves bus invalidation"],
      ["False Sharing", "Two cores modify independent variables residing in the same cache line, causing ping-pong invalidations.", "64-byte line contention"],
      ["Write-Back vs Write-Through", "Write-back updates memory only on eviction (needs dirty bit); write-through updates cache and memory together.", "Dirty bit trade-off"],
      ["3 Cs of Cache Misses", "Compulsory (cold start), Capacity (cache smaller than working set), Conflict (set associativity collision).", "Compulsory/Capacity/Conflict"],
      ["VIPT Cache Trick", "Virtually Indexed, Physically Tagged lets TLB lookup run in parallel with cache SRAM indexing.", "Index bits <= page offset"],
      ["5 Stages of RISC-V Pipeline", "IF (Fetch), ID (Decode), EX (Execute), MEM (Memory), WB (Writeback).", "Classic 5-stage"],
      ["Load-Use Hazard", "Instruction immediately uses register loaded by preceding LW; even with forwarding requires 1 stall bubble.", "MEM->EX timing"],
      ["EX-to-EX Forwarding", "Routes ALU output from EX/MEM pipeline register straight into next instruction's ALU input.", "Eliminates ALU RAW stall"],
      ["2-Bit Branch Predictor", "Uses 4 states (Strongly/Weakly Taken/Not Taken) requiring two consecutive misses to flip prediction.", "Hysteresis for loops"],
      ["Structural Hazard", "Two instructions attempt to use the same hardware unit (e.g., unified memory) in the same clock cycle.", "Separate I$/D$ fixes"],
      ["Control Hazard Mitigation", "Static predict-not-taken, delayed branch slots, dynamic BHT/BTB, and speculative execution.", "Flushes pipeline on miss"],
      ["AMAT Formula", "AMAT = Hit Time + (Miss Rate × Miss Penalty).", "Average Memory Access Time"],
      ["Amdahl's Law", "Speedup = 1 / ((1 - f) + f / s), bounded by unparallelizable fraction (1 - f).", "Serial bottleneck"],
      ["Iron Law of CPU Performance", "CPU Time = Instruction Count × CPI × Clock Cycle Time.", "3 performance pillars"],
      ["Direct-Mapped Cache Indexing", "Block address mod Number of Sets; index bits select single way per set.", "1-way set associative"],
      ["Tag Bits Purpose", "Stored in cache metadata to verify upper physical address bits match requested memory block.", "Hit comparison"],
      ["LRU Replacement Policy", "Evicts Least Recently Used block within a set; approximated via pseudo-LRU tree in high associativity.", "Temporal locality"],
      ["TLB Shootdown", "Inter-processor interrupt invalidating stale TLB entries across cores after OS page table updates.", "Multicore OS cost"],
      ["Page Fault Handler", "OS traps exception, fetches page from backing store, updates PTE valid bit, and restarts faulting instruction.", "Precise exception"],
      ["RISC-V R-Type Fields", "opcode (7), rd (5), funct3 (3), rs1 (5), rs2 (5), funct7 (7).", "Register-register"],
      ["RISC-V JAL vs JALR", "JAL uses PC-relative immediate; JALR adds immediate to base register rs1 for indirect jumps/returns.", "Link register ra"],
      ["Out-of-Order Tomasulo", "Uses Reservation Stations, Common Data Bus (CDB), and register renaming to eliminate WAR/WAW.", "Dynamic scheduling"],
      ["ROB (Reorder Buffer)", "Holds speculative results in program order until architectural commit, enabling precise interrupts.", "In-order commit"],
      ["SIMD Vector Lane", "Single instruction operates synchronously across packed lanes (e.g., RVV or AVX) for data parallelism.", "Matrix/media loops"],
      ["Store Buffer", "FIFO queue buffering pending store values before L1 commit so subsequent ALU ops avoid stalling.", "Needs store-to-load forward"],
      ["Directory Coherence", "Central/distributed directory tracks sharer bitvectors per block, avoiding O(N) bus broadcast.", "Scales past 16 cores"],
      ["Inclusion Property", "L2 contains a superset of all blocks in L1, simplifying snooping filter checks.", "Back-invalidation on evict"],
      ["Critical Word First", "Memory sends requested word of a cache block first so CPU resumes before full line arrives.", "Reduces miss penalty"],
      ["Prefetching Timeliness", "Prefetch issued too early causes cache pollution; too late leaves stall cycles exposed.", "Hardware stride prefetcher"],
    ],
    "MATH-240": [
      ["Rank-Nullity Theorem", "For m×n matrix A: rank(A) + nullity(A) = n (number of columns).", "dim C(A) + dim N(A) = n"],
      ["Four Fundamental Subspaces", "Row space C(A^T) perp Nullspace N(A) in R^n; Col space C(A) perp Left Nullspace N(A^T) in R^m.", "Strang's big picture"],
      ["Pivot Columns & Basis", "The pivot columns of the original matrix A (not RREF R) form a basis for Column Space C(A).", "Original columns"],
      ["Span & Linear Independence", "Basis = minimal spanning set = maximal linearly independent set; every basis has dim(V) vectors.", "Exact count = dimension"],
      ["LU Factorization", "Decomposes A = L U (Lower triangular with 1s on diagonal × Upper triangular) matching elimination steps.", "Fast repeated solves"],
      ["Determinant Properties", "det(AB) = det(A)det(B); det(A^T) = det(A); row swap flips sign; det(A) != 0 iff invertible.", "Invertibility test"],
      ["Characteristic Polynomial", "Roots of p(λ) = det(A - λI) = 0 give eigenvalues λ of square matrix A.", "Trace = sum, det = prod"],
      ["Trace & Eigenvalue Sum", "tr(A) = sum of diagonal entries = sum of all eigenvalues (counted with algebraic multiplicity).", "Quick check in exams"],
      ["Geometric vs Algebraic Mult.", "Geometric mult = dim N(A - λI); matrix is diagonalizable iff GM == AM for every eigenvalue.", "Defect if GM < AM"],
      ["Diagonalization A = SΛS^(-1)", "Columns of S are n linearly independent eigenvectors; Λ holds eigenvalues on main diagonal.", "A^k = S Λ^k S^(-1)"],
      ["Gram-Schmidt Process", "Iterative subtraction of projections v_k - sum proj_{q_j}(v_k) produces orthonormal basis Q.", "Gives A = QR"],
      ["QR Decomposition", "A = QR where Q has orthonormal columns (Q^T Q = I) and R is upper triangular.", "Numerically stable LS"],
      ["Normal Equations", "Least-squares minimizer x-hat of ||Ax - b||_2 solves A^T A x-hat = A^T b.", "Projection onto C(A)"],
      ["Projection Matrix P", "Orthogonal projection onto C(A) is P = A(A^T A)^(-1) A^T; P^2 = P and P^T = P.", "Symmetric & idempotent"],
      ["Spectral Theorem", "Every real symmetric matrix (A = A^T) has real eigenvalues and orthogonal eigenvectors: A = QΛQ^T.", "Always diagonalizable"],
      ["Positive Definite Matrix", "Symmetric A with all λ_i > 0, x^T A x > 0 for x != 0, and all leading principal minors > 0.", "Cholesky A = L L^T"],
      ["SVD Formula", "Any m×n matrix A factors as A = U Σ V^T where U,V are orthogonal and Σ >= 0 diagonal.", "Applies to rectangular A"],
      ["Singular Values", "σ_i = sqrt(λ_i(A^T A)); nonzero count equals rank(A).", "Always >= 0"],
      ["Eckart-Young Theorem", "Truncating SVD to top k singular values gives closest rank-k approximation in L2 & Frobenius norm.", "Optimal low-rank approx"],
      ["Pseudoinverse A^+", "V Σ^+ U^T flips nonzero singular values 1/σ_i, returning minimum-norm least-squares solution.", "SVD inverse"],
      ["Orthogonal Matrix Q", "Square matrix with Q^(-1) = Q^T; preserves Euclidean lengths ||Qx|| = ||x|| and angles.", "det(Q) = +/- 1"],
      ["Nullspace Dimension Formula", "dim N(A) = n - r equals the number of free variables in Rx = 0.", "Special solutions"],
      ["Change of Basis Matrix", "[T]_B = P^(-1) [T]_E P relates linear operator representations across bases (similar matrices).", "Preserves eigenvalues"],
      ["Symmetric Similarity", "Similar matrices share trace, determinant, rank, and characteristic polynomial.", "Invariant spectrum"],
      ["Cauchy-Schwarz Inequality", "|u · v| <= ||u|| ||v||, with equality iff u and v are linearly dependent.", "Defines cosine angle"],
      ["Markov Matrix Steady State", "Columns sum to 1 (entries >= 0); largest eigenvalue is λ = 1 whose eigenvector is steady state.", "Stochastic matrix"],
      ["Matrix Exponential e^(At)", "Solves du/dt = Au with u(0) = u_0; equals S e^(Λt) S^(-1) when A is diagonalizable.", "Coupled ODE systems"],
      ["Condition Number κ(A)", "κ_2(A) = σ_max / σ_min; measures output sensitivity to input/floating-point perturbations.", "1 for orthogonal Q"],
      ["Skew-Symmetric Matrix", "A^T = -A implies purely imaginary eigenvalues and zero diagonal entries.", "x^T A x = 0"],
      ["Four Matrix Factorizations", "LU (elimination), QR (orthonormal), SΛS^(-1) (powers), UΣV^T (all matrices / data).", "Master summary"],
    ],
    "PHYS-210": [
      ["Coulomb's Law", "F = (1 / 4πε_0) (q_1 q_2 / r^2) r-hat; superposition holds linearly for point & continuous charges.", "Inverse-square vector"],
      ["Gauss's Law (Integral & Diff)", "∮ E · dA = Q_enc / ε_0  <=>  ∇ · E = ρ / ε_0.", "Spherical/cylindrical sym"],
      ["Electrostatic Field Curl", "∇ × E = 0 in electrostatics, guaranteeing E = -∇V and path-independent potential.", "Conservative field"],
      ["Energy Density in E-Field", "u_E = (1/2) ε_0 E^2 (in vacuum); total energy U = ∫ u_E dτ.", "Quadratic in E"],
      ["Parallel-Plate Capacitance", "C = κε_0 A / d with dielectric constant κ; stored energy U = 1/2 C V^2.", "Dielectric lowers E"],
      ["Conductor Inside Field", "Inside a static conductor E = 0, net charge resides purely on surface, V is equipotential.", "Faraday cage shielding"],
      ["Boundary Conditions for E", "E_parallel is continuous; E_perp jumps by σ / ε_0 across surface charge density σ.", "Gaussian pillbox proof"],
      ["Lorentz Force Law", "F = q (E + v × B); magnetic force does zero mechanical work since v ⊥ (v × B).", "Cyclotron motion"],
      ["Biot-Savart Law", "dB = (μ_0 / 4π) (I dl × r-hat) / r^2; gives field from steady current filaments.", "Right-hand rule"],
      ["Ampere's Circuital Law", "∮ B · dl = μ_0 I_enc  <=>  ∇ × B = μ_0 J (magnetostatics).", "Long wire & solenoid"],
      ["Solenoid Magnetic Field", "Inside ideal infinite solenoid B = μ_0 n I along axis; outside B ≈ 0.", "n = turns per meter"],
      ["Helmholtz Coil Geometry", "Two identical circular coils separated by d = R produce uniform axial field d^2B/dx^2 = 0 at midpoint.", "B_mid = (4/5)^(3/2) μ_0 N I / R"],
      ["No Magnetic Monopoles", "∇ · B = 0 everywhere; net magnetic flux through any closed surface is zero.", "Closed field loops"],
      ["Faraday's Law of Induction", "EMF = -dΦ_B/dt  <=>  ∇ × E = -∂B/∂t.", "Induced non-conservative E"],
      ["Lenz's Law", "Induced current creates magnetic flux opposing the change in external magnetic flux.", "Minus sign in Faraday"],
      ["Self-Inductance L", "Φ_B = L I, EMF = -L dI/dt; stored magnetic energy U_B = 1/2 L I^2.", "Solenoid L = μ_0 n^2 A l"],
      ["Energy Density in B-Field", "u_B = B^2 / (2 μ_0) in vacuum.", "Analogous to u_E"],
      ["Impedance of Inductor & Cap", "Z_L = j ω L (+90° lead), Z_C = 1 / (j ω C) (-90° lag).", "Phasor domain R + jX"],
      ["RLC Resonance Frequency", "ω_0 = 1 / √(LC), where inductive and capacitive reactances cancel (X_L = X_C) and Z = R.", "Zero phase angle"],
      ["Quality Factor Q", "Q = ω_0 L / R = ω_0 / Δω; measures sharpness of resonance peak and energy stored vs dissipated.", "Narrower bandwidth = higher Q"],
      ["Displacement Current", "J_d = ε_0 ∂E/∂t added by Maxwell to Ampere's Law ensures charge continuity between capacitor plates.", "∇ × B = μ_0 J + μ_0 ε_0 ∂E/∂t"],
      ["Speed of EM Waves", "c = 1 / √(μ_0 ε_0) ≈ 3.00 × 10^8 m/s derived directly from Maxwell curl equations.", "Light is EM wave"],
      ["Poynting Vector S", "S = (1 / μ_0) (E × B); gives instantaneous directional energy flux (W/m^2).", "Direction of propagation"],
      ["Ohm's Law Microscopic", "J = σ E where σ is electrical conductivity; power dissipation density p = J · E.", "Macroscopic V = I R"],
      ["Kirchhoff Loop & Junction", "∑ I_in = ∑ I_out (charge conservation); ∑ ΔV = 0 around closed DC loop.", "Circuit analysis basis"],
      ["RL Time Constant", "τ = L / R; current rises/decays exponentially with e^(-t/τ).", "Dual of RC τ = R C"],
      ["Transformer Turns Ratio", "V_2 / V_1 = N_2 / N_1 while ideal power V_1 I_1 = V_2 I_2 holds for sinusoidal flux.", "Mutual inductance coupling"],
      ["Hall Effect Voltage", "V_H = (I B) / (n q t) across transverse strip width; measures carrier sign and magnetic flux density.", "Lab probe sensor"],
      ["Dipole Electric Field Decay", "Far-field electric dipole potential falls as 1/r^2 and E falls as 1/r^3.", "Oscillating dipole radiates"],
      ["Maxwell Equations Summary", "1) ∇·E = ρ/ε_0; 2) ∇·B = 0; 3) ∇×E = -∂B/∂t; 4) ∇×B = μ_0 J + μ_0 ε_0 ∂E/∂t.", "Unified E&M"],
    ],
    "ENG-205": [
      ["Audience Persona Matrix", "Classifies readers into Primary (decision makers), Secondary (implementers), and Gatekeepers (compliance).", "Shapes depth & tone"],
      ["BLUF (Bottom Line Up Front)", "State recommendation, metric, or key verdict in the opening paragraph before supporting detail.", "Executive scannability"],
      ["Architecture Decision Record", "1-page capture of Context, Decision, Alternatives Considered, and Consequences for engineering teams.", "ADR template"],
      ["Active Voice Advantage", "Places actor as grammatical subject ('The cache invalidates...' vs 'Lines are invalidated...'), clarifying ownership.", "Avoid zombie nouns"],
      ["Eliminating Nominalizations", "Convert hidden verbs ('make an evaluation of' -> 'evaluate'; 'perform a comparison' -> 'compare').", "Tightens prose 25%"],
      ["Assertion-Evidence Slide Rule", "Use a full-sentence takeaway headline instead of topic labels, paired with visual proof instead of bullet walls.", "ENG-205 presentation"],
      ["IMRaD Structure", "Introduction, Methods, Results, and Discussion — canonical backbone of empirical STEM papers.", "Logical flow"],
      ["Parallel List Construction", "Keep every bullet in a list grammatically consistent (all imperative verbs or all noun phrases).", "Scannability rule"],
      ["Executive Summary Scope", "Standalone ~150-word condensation covering problem, method, quantitative result, and next step.", "Not just a teaser"],
      ["Error Taxonomy in API Docs", "Document HTTP code, machine-readable error code, human cause, and concrete remediation steps.", "Actionable docs"],
      ["Chartjunk Principle (Tufte)", "Maximize data-ink ratio by removing 3D bars, heavy gridlines, and redundant legends.", "Direct line labels"],
      ["Percentile vs Mean Reporting", "Report p50/p95/p99 alongside means for skewed latency data to prevent hiding tail spikes.", "Benchmark rigor"],
      ["Subject-Verb Proximity", "Avoid long intervening clauses between subject and main verb so readers parse sentences on first pass.", "Max 7–10 words gap"],
      ["Given-New Information Chain", "Start each sentence with familiar context from the prior sentence; place new emphasis at the end.", "Cohesion glue"],
      ["Scope Creep in Proposals", "Explicit 'Out of Scope' section protects project budget and clarifies deliverable boundaries.", "Proposal essential"],
      ["Synthesizing Sources", "Group citations by shared themes or design trade-offs rather than writing isolated summary paragraphs.", "Literature review"],
      ["Hedging Calibration", "Distinguish observed data ('measured 18% lower latency') from extrapolation ('suggests applicability to...').", "Scientific credibility"],
      ["IEEE Numeric Citations", "Bracketed numbers [1] matched in order of appearance to numbered reference list.", "Engineering standard"],
      ["Figure Caption Autonomy", "Every figure caption must define axes/units and state the observed conclusion without forcing text lookup.", "Self-contained visual"],
      ["Usability Severity Rubric", "Rate doc/UI issues across Frequency × Impact × Persistence from P0 (blocker) to P3 (cosmetic).", "Audit triage"],
      ["Readability Metrics Caveat", "Flesch-Kincaid ignores domain nuance; prioritize structural hierarchy and precise terms over short words alone.", "Technical nuance"],
      ["Peer Review Constructive Frame", "Separate structural thesis feedback (macro) from line-level grammar fixes (micro).", "2-pass editing"],
      ["Procedural Step Numbering", "Use numbered lists strictly for sequential steps; use bullets for unordered options or checklists.", "Task clarity"],
      ["Admonitions Sparingly", "Reserve WARNING/CAUTION callouts for irreversible data loss or hardware hazards to prevent alert fatigue.", "ISO doc convention"],
      ["Abstract vs Conclusion", "Abstract previews problem + headline finding + method; Conclusion synthesizes implications & limitations.", "Bookends"],
      ["Table Alignment Rules", "Left-align text columns, right-align numbers with consistent decimal precision.", "Rapid visual scan"],
      ["Code Snippet Completeness", "Include imports, sample inputs, and expected output so readers can verify behavior deterministically.", "Developer UX"],
      ["Q&A Bridge Technique", "Acknowledge question, answer directly in 1–2 sentences, and link back to core evidence slide.", "Talk defense"],
      ["Versioned Changelogs", "Group releases by Added / Changed / Fixed / Breaking so operators assess upgrade risk instantly.", "Keep a Changelog"],
      ["Deterministic Local-First Framing", "Contrast unpredictable cloud dependencies against offline SQLite persistence in the ENG-205 Research Essay.", "Essay thesis"],
    ],
    "DES-310": [
      ["Principle 1: Equitable Use", "Design is useful and marketable to people with diverse abilities without stigmatizing any group.", "Universal Design #1"],
      ["Principle 2: Flexibility in Use", "Accommodates wide preferences & abilities (left/right handedness, adjustable pacing).", "Universal Design #2"],
      ["Principle 3: Simple & Intuitive", "Eliminates unnecessary complexity; aligns with user intuition and provides clear feedback.", "Universal Design #3"],
      ["Principle 4: Perceptible Info", "Communicates essential info across ambient conditions using redundant visual, verbal, tactile modes.", "Universal Design #4"],
      ["Principle 5: Tolerance for Error", "Minimizes hazards of accidental actions with undo, confirmations, and fail-safe defaults.", "Universal Design #5"],
      ["Principle 6: Low Physical Effort", "Used efficiently and comfortably with minimum fatigue and sustained force.", "Universal Design #6"],
      ["Principle 7: Size & Space", "Provides appropriate reach, posture, and clearance regardless of body size or mobility aid.", "Universal Design #7"],
      ["WCAG 4 POUR Pillars", "Perceivable, Operable, Understandable, Robust.", "WCAG 2.2 foundation"],
      ["Contrast Ratio AA vs AAA", "Normal text needs >= 4.5:1 for AA (7:1 for AAA); large text (>=18pt or 14pt bold) needs >= 3:1.", "Luminance ratio"],
      ["WCAG Non-Text Contrast", "UI controls, focus rings, and chart symbols require >= 3:1 contrast against adjacent backgrounds.", "SC 1.4.11"],
      ["WCAG 2.2 Target Size Minimum", "Pointer interactive targets must be at least 24×24 CSS px (or adequately spaced), 44×44 ideal.", "Touch & tremor safety"],
      ["Focus Visible & Not Obscured", "Keyboard focus ring must never be hidden behind sticky headers or modals (WCAG 2.2 SC 2.4.11).", "Keyboard navigation"],
      ["ARIA First Rule", "Use native semantic HTML (<button>, <nav>, <main>) whenever possible before adding ARIA attributes.", "Built-in keyboard/AT"],
      ["aria-live Polite vs Assertive", "Polite waits for current speech to finish; Assertive interrupts immediately (reserve for urgent alerts).", "Screen reader UX"],
      ["Roving Tabindex Pattern", "Composite widgets (toolbars, grids) keep tabindex=0 on active item and -1 on siblings, arrow-key navigated.", "Reduces Tab stops"],
      ["Redundant Coding Rule", "Never rely on color alone (red/green) to convey error or status — pair with icon, pattern, or text.", "Deuteranopia safe"],
      ["Prefers-Reduced-Motion", "Respect OS reduced-motion setting by replacing sliding/zooming animations with cross-fades or instant state.", "Vestibular safety"],
      ["Tactile Index Marker", "Raised physical pip at top/home position lets low-vision users orient rotary dials without looking.", "DES-310 multimeter"],
      ["Accessible SVG Role Graph", "Give root <svg> role='img' + descriptive <title>/<desc>, or expose interactive nodes with tabindex.", "STEM charts"],
      ["Captions vs Audio Description", "Captions transcribe dialogue & SFX for D/deaf users; Audio Description narrates visual actions for blind users.", "Synchronized media"],
      ["Readable Line Measure", "Optimal prose width 50–75 characters with line-height >= 1.5 prevents line-skipping for dyslexic readers.", "SC 1.4.12 spacing"],
      ["Avoid Timeout Traps", "Warn users and let them extend timers at least 10× unless real-time competition requires strict limits.", "SC 2.2.1 Timing"],
      ["Consistent Navigation Order", "Keep primary left dock / landmarks in predictable order across every screen to cut spatial relearning.", "SC 3.2.3"],
      ["Haptic & Auditory Earcons", "Distinct crisp frequency shifts (ascending vs descending) confirm mode changes without visual gaze.", "Multimodal feedback"],
      ["Universal vs Specialized Design", "Curb cuts help wheelchairs, strollers, and luggage alike — universal solutions scale beyond niche aids.", "Curb-cut effect"],
      ["Assistive Switch Scanning", "Sequential highlight cycling lets single-switch motor users operate complex interfaces reliably.", "Motor access"],
      ["Form Error Identification", "Highlight invalid field programmatically (aria-invalid), state exact error in text, and preserve user input.", "SC 3.3.1 & 3.3.3"],
      ["Ergonomic Pinch vs Power Grip", "Larger grooved knobs allow whole-hand torque for arthritic hands instead of precision pinch force.", "Hardware UD"],
      ["Cognitive Chunking Limit", "Group complex dashboards into 3–5 clear zones with plain headings to aid executive-function focus.", "Calm interfaces"],
      ["Co-Design Principle", "'Nothing about us without us' — validate prototypes directly with assistive technology users early.", "Iterative testing"],
    ],
  };

  const flashcardDecks: any[] = [];
  const flashcards: any[] = [];
  courses.forEach((c) => {
    const deckId = `demo_deck_${c.id.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
    flashcardDecks.push({
      id: deckId,
      courseId: c.id,
      title: `${c.code} ${c.subject} — Fall 2026 Master Deck`,
      description: `30 curated mastery cards for ${c.code} (${c.instructor})`,
      sourceDocumentId: `demo_doc_${courses.indexOf(c) * 8 + 1}`,
      tags: [c.code.toLowerCase(), "fall-2026", "finals"],
      createdAt: FALL_2026_BASE_TS - 86400000 * 14,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
    });
    const list = flashcardSeedByCourse[c.id] || [];
    list.forEach(([front, back, hint], i) => {
      flashcards.push({
        id: `demo_card_${c.id.toLowerCase().replace(/[^a-z0-9]/g, "")}_${i + 1}`,
        deckId,
        front,
        back,
        hint,
        sourceRef: { courseId: c.id, docTitle: `${c.code} Lecture Notes` },
        reviewCount: (i % 4),
        easeFactor: 2.5,
        createdAt: FALL_2026_BASE_TS - 86400000 * 14 + i * 1000,
        updatedAt: FALL_2026_BASE_TS,
        isDemo: true,
      });
    });
  }); // 5 decks * 30 = 150 flashcards!

  // --- 8. 5 COURSE-SPECIFIC FINALS STUDY GUIDES ---
  const studyGuides = [
    {
      id: "demo_guide_cs304",
      courseId: "CS-304",
      title: "CS-304 Computer Architecture — Final Exam Study Guide",
      content: "Comprehensive Fall 2026 finals guide covering Dr. Ryan Chen's final (Dec 14, 9:00 AM, Technology 204, Weight 30%, Prep 65%). Focus areas: 5-stage pipeline hazard forwarding, 2-bit branch predictors, AMAT, set-associative caches, MSI/MESI coherence, and TLB page tables.",
      sections: [
        { heading: "1. Pipelining & Hazard Resolution", points: ["Distinguish RAW, WAR, WAW data hazards and structural conflicts", "EX-to-EX & MEM-to-EX forwarding bypass paths", "Load-use 1-cycle stall interlock & branch flush penalty"], keyTerms: ["CPI", "Forwarding", "Stall Bubble", "2-Bit Predictor"] },
        { heading: "2. Memory Hierarchy & Cache Performance", points: ["AMAT = Hit Time + Miss Rate × Miss Penalty", "Tag / Index / Block Offset bit calculations for direct-mapped & N-way caches", "Compulsory, Capacity, Conflict misses & Write-Back dirty bit"], keyTerms: ["AMAT", "Set Associative", "LRU", "Write-Back"] },
        { heading: "3. Cache Coherence & Virtual Memory", points: ["MSI vs MESI state transitions on PrRd/PrWr/BusRd/BusRdX", "False sharing elimination via cache-line alignment", "VIPT L1 indexing constraint (index + offset <= page size) & TLB hits"], keyTerms: ["MESI", "Snooping", "Directory", "TLB"] },
      ],
      sourceDocumentIds: ["demo_doc_1", "demo_doc_5"],
      createdAt: FALL_2026_BASE_TS,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
    },
    {
      id: "demo_guide_math240",
      courseId: "MATH-240",
      title: "MATH-240 Linear Algebra — Final Exam Study Guide",
      content: "Comprehensive Fall 2026 finals guide for Prof. Elena Brooks' exam (Dec 15, 11:00 AM, Science 108, Weight 25%, Prep 80%). Covers four fundamental subspaces, Gram-Schmidt QR, eigenvalues, spectral decomposition, and SVD.",
      sections: [
        { heading: "1. Four Fundamental Subspaces & Rank", points: ["C(A^T) orthogonal to N(A) in R^n; C(A) orthogonal to N(A^T) in R^m", "rank(A) + nullity(A) = n", "Finding pivot columns vs free-variable special solutions"], keyTerms: ["Rank-Nullity", "Basis", "Orthogonal Complement"] },
        { heading: "2. Projections, Least Squares & QR", points: ["Normal equations A^T A x-hat = A^T b and projection P = A(A^T A)^(-1) A^T", "Gram-Schmidt construction producing A = QR with Q^T Q = I", "Solving least squares safely via R x-hat = Q^T b"], keyTerms: ["Gram-Schmidt", "QR Factorization", "Least Squares"] },
        { heading: "3. Eigenvalues, Spectral Theorem & SVD", points: ["Characteristic equation det(A - λI) = 0; algebraic vs geometric multiplicity", "Symmetric A = QΛQ^T always has real eigenvalues & orthogonal basis", "SVD A = UΣV^T and rank-k Eckart-Young image approximation"], keyTerms: ["Spectral Theorem", "SVD", "Positive Definite"] },
      ],
      sourceDocumentIds: ["demo_doc_9", "demo_doc_13"],
      createdAt: FALL_2026_BASE_TS,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
    },
    {
      id: "demo_guide_phys210",
      courseId: "PHYS-210",
      title: "PHYS-210 Electromagnetism — Final Exam Study Guide",
      content: "Comprehensive Fall 2026 finals guide for Dr. Marcus Patel's exam (Dec 16, 9:00 AM, Science Lab 310, Weight 30%, Prep 40%). Priority focus given higher weight & lower current readiness.",
      sections: [
        { heading: "1. Electrostatics & Capacitance", points: ["Gauss's Law in spherical, cylindrical, and planar symmetry", "Potential difference ΔV = -∫ E · dl and E = -∇V", "Energy density u_E = (1/2) ε_0 E^2 and dielectric polarization"], keyTerms: ["Gauss Law", "Equipotential", "Permittivity"] },
        { heading: "2. Magnetostatics & Faraday Induction", points: ["Biot-Savart on axial loops & Helmholtz coil uniformity", "Ampere's Law ∮ B · dl = μ_0 I_enc", "Faraday EMF = -dΦ_B/dt, Lenz's Law direction, and self-inductance L"], keyTerms: ["Biot-Savart", "Lorentz Force", "Faraday Induction"] },
        { heading: "3. Driven RLC Circuits & Maxwell's Equations", points: ["Impedance Z = R + j(ωL - 1/(ωC)), resonance ω_0 = 1/√(LC)", "Quality factor Q = ω_0 L / R and half-power bandwidth Δω", "Displacement current ε_0 ∂E/∂t & wave speed c = 1/√(μ_0 ε_0)"], keyTerms: ["Resonance", "Phasor", "Maxwell Displacement"] },
      ],
      sourceDocumentIds: ["demo_doc_17", "demo_doc_21"],
      createdAt: FALL_2026_BASE_TS,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
    },
    {
      id: "demo_guide_eng205",
      courseId: "ENG-205",
      title: "ENG-205 Technical Writing — Final Exam Study Guide",
      content: "Comprehensive Fall 2026 finals guide for Prof. Sarah Morgan's exam (Dec 17, 1:00 PM, Humanities 105, Weight 20%, Prep 85%).",
      sections: [
        { heading: "1. Rhetorical Strategy & Proposals", points: ["Audience persona matrix (Primary, Secondary, Gatekeeper)", "BLUF executive framing & explicit Scope / Out-of-Scope boundaries", "Quantified baselines and risk-mitigation matrices"], keyTerms: ["BLUF", "Persona Matrix", "ADR"] },
        { heading: "2. Clarity, Editing & Documentation", points: ["Eliminating nominalizations & passive ambiguity", "Given-New sentence chaining & parallel list grammar", "REST API contracts, runnable code snippets, and error taxonomies"], keyTerms: ["Active Voice", "Nominalization", "Given-New Chain"] },
        { heading: "3. Visual Rhetoric & Technical Talks", points: ["High data-ink ratio charts & autonomous captions", "Assertion-evidence slides (full-sentence headline + visual evidence)", "Tail-latency percentile reporting vs misleading averages"], keyTerms: ["Assertion-Evidence", "Data-Ink Ratio", "IEEE Style"] },
      ],
      sourceDocumentIds: ["demo_doc_25", "demo_doc_29"],
      createdAt: FALL_2026_BASE_TS,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
    },
    {
      id: "demo_guide_des310",
      courseId: "DES-310",
      title: "DES-310 Universal Design — Final Review Study Guide",
      content: "Comprehensive Fall 2026 jury review guide for Prof. Maya Thompson's Universal Design Review (Dec 18, 10:00 AM, Design Studio 401, Weight 25%, Prep 55%).",
      sections: [
        { heading: "1. Seven Principles of Universal Design", points: ["Equitable Use, Flexibility in Use, Simple & Intuitive", "Perceptible Information & Tolerance for Error", "Low Physical Effort & Size and Space for Approach"], keyTerms: ["7 Principles", "Curb-Cut Effect", "Tolerance for Error"] },
        { heading: "2. WCAG 2.2 & Screen Reader Engineering", points: ["POUR pillars: Perceivable, Operable, Understandable, Robust", "Contrast ratios (4.5:1 text, 3:1 UI/focus) & 24×24 target sizing", "Native semantic HTML, aria-live politeness, and roving tabindex"], keyTerms: ["WCAG 2.2", "POUR", "Roving Tabindex"] },
        { heading: "3. Tactile Hardware & Usability Testing", points: ["Rotary index pips, audible/haptic earcons, redundant non-color coding", "Ergonomic pinch vs whole-hand torque in assistive instruments", "Think-aloud assistive tech usability severity triage"], keyTerms: ["Tactile Detent", "Sonification", "Co-Design"] },
      ],
      sourceDocumentIds: ["demo_doc_33", "demo_doc_37"],
      createdAt: FALL_2026_BASE_TS,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
    },
  ];

  // --- 9. ESSAY TO SLIDES: ENG-205 Technical Research Essay (12 Slides) ---
  const presentations = [
    {
      id: "demo_pres_eng205_essay",
      courseId: "ENG-205",
      title: "Deterministic Local-First Academic Workspaces (ENG-205 Essay)",
      sourceDocumentId: "demo_doc_25",
      createdAt: FALL_2026_BASE_TS,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
      slides: [
        { id: 1, title: "Title & Core Thesis", lead: "<strong>Deterministic Local-First Academic Workspaces</strong> bridge sub-10ms student responsiveness with sovereign data ownership.", theme: "paper", showTape: true, notes: "Open ENG-205 presentation: state thesis clearly in 20 seconds.", bullets: [{ head: "Presenter", body: "Alex Rivera (ST-2026-0042) · ENG-205 Technical Research Essay" }, { head: "Institution", body: "Solaris University of Technology — Fall 2026" }, { head: "Core Claim", body: "Local SQLite state + deterministic scheduling eliminates unnecessary cloud latency." }] },
        { id: 2, title: "1. Problem Framing", lead: "<strong>Cloud-only study portals</strong> stall during campus Wi-Fi congestion and burn AI tokens on routine sorting.", theme: "orange", showTape: true, notes: "Cite campus survey of 120 CSE sophomores.", bullets: [{ head: "Latency Spikes", body: "Round-trip LMS queries average 680ms during peak exam weeks." }, { head: "Token Waste", body: "Generative calls used for static calendar filtering cost 40x excess compute." }, { head: "Fragmentation", body: "Notes, deadlines, and flashcards live across 5 disconnected tabs." }] },
        { id: 3, title: "2. Research Methodology", lead: "<strong>Comparative Systems Audit</strong> evaluating local SQLite vs remote REST-only study controllers.", theme: "paper", showTape: false, notes: "Explain deterministic benchmark harness.", bullets: [{ head: "Dataset Scope", body: "5 courses, 40 assignments, 45 grades, 85 schedule events." }, { head: "Metrics Tracked", body: "p95 query latency, token expenditure, and offline survival rate." }, { head: "Validation", body: "100% deterministic fixture parity across course switches." }] },
        { id: 4, title: "3. Local-First Data Model", lead: "<strong>Normalized SQLite Authority</strong> stores courses, deadlines, chunks, and decks alongside WAL journaling.", theme: "ink", showTape: true, notes: "Walk through relational foreign-key safety.", bullets: [{ head: "Indexed Lookups", body: "Course-scoped filtering completes in < 2ms locally." }, { head: "Tagged Isolation", body: "Demo simulation records stay strictly separate from personal Google OAuth accounts." }, { head: "Portability", body: "Single-file JSON export preserves full academic history." }] },
        { id: 5, title: "4. Zero-Token Course Switching", lead: "<strong>Shared Context Propagation</strong> updates controller views and 7 companion tools instantaneously.", theme: "paper", showTape: true, notes: "Demonstrate CS-304 -> PHYS-210 state synchronization.", bullets: [{ head: "Single Selection Event", body: "Changing active course filters rings, gradebook, Mind Feed, and Knowledge Base." }, { head: "Zero Inference Cost", body: "All syllabus metadata, flashcards, and timelines render deterministically." }, { head: "Context Readiness", body: "Primary AI Chat receives pre-assembled context only when prompted." }] },
        { id: 6, title: "5. Evidence & Benchmarks", lead: "<strong>Measured 42× Latency Reduction</strong> across common planner and flashcard interactions.", theme: "orange", showTape: true, notes: "Pause on p95 numbers vs mean.", bullets: [{ head: "Query p95", body: "1.8ms local SQLite vs 760ms cloud LMS REST polling." }, { head: "Offline Uptime", body: "100% full read/write study continuity without network access." }, { head: "AI Token Spend", body: "0 tokens consumed for routine schedule, grade, and deck rendering." }] },
        { id: 7, title: "6. Accessibility Synthesis", lead: "<strong>Universal Design Alignment</strong> merges technical clarity with WCAG 2.2 keyboard & contrast rigor.", theme: "paper", showTape: false, notes: "Cross-reference DES-310 findings.", bullets: [{ head: "Keyboard Parity", body: "Roving focus and logical landmark headings speed screen-reader triage." }, { head: "Visual Restraint", body: "4.5:1+ contrast paired with redundant status labels." }, { head: "Calm Cognitive Load", body: "Course-scoped filtering hides irrelevant deadlines during deep focus." }] },
        { id: 8, title: "7. Sync Boundary Architecture", lead: "<strong>Strict External Guardrails</strong> protect official registrar deadlines and user Google Calendars.", theme: "ink", showTape: true, notes: "Highlight read-only vs mutable user study blocks.", bullets: [{ head: "Read-Only Institutional Data", body: "Official exam times & registrar deadlines cannot be overwritten." }, { head: "Account Safety", body: "Simulation datasets never push synthetic records into external Google tasks." }, { head: "Selective Sync", body: "User-created personal study blocks opt into calendar sync explicitly." }] },
        { id: 9, title: "8. Retrieval-Augmented Study", lead: "<strong>Pre-Indexed Document Chunks</strong> ground exam prep directly in lecture notes and peer-reviewed sources.", theme: "paper", showTape: true, notes: "40 KB documents split cleanly at markdown headings.", bullets: [{ head: "Heading-Aware Chunking", body: "Preserves theorem proofs and coherence diagrams intact." }, { head: "Term Scoring", body: "Deterministic lexical ranking retrieves top passages offline." }, { head: "Citation Traceability", body: "Every card and study guide section cites its source document." }] },
        { id: 10, title: "9. Limitations & Risks", lead: "<strong>Conflict Resolution & Multi-Device Drift</strong> remain open engineering challenges for local stores.", theme: "orange", showTape: false, notes: "Balanced engineering honesty per ENG-205 rubric.", bullets: [{ head: "Single-Device Affinity", body: "Browser storage varies across machines unless backed by server SQLite." }, { head: "Schema Evolution", body: "Safe additive migrations are required to preserve historical grades." }, { head: "Mitigation", body: "Deterministic reset & export hooks guarantee recoverability." }] },
        { id: 11, title: "10. Engineering Recommendations", lead: "<strong>Adopt Hybrid Local Authority</strong> for university student command centers in 2027.", theme: "paper", showTape: true, notes: "Actionable 3-step roadmap.", bullets: [{ head: "Phase 1", body: "Standardize course-scoped SQLite schemas across study widgets." }, { head: "Phase 2", body: "Enforce zero-token deterministic defaults before optional local LLM assist." }, { head: "Phase 3", body: "Require explicit user consent and account isolation on external OAuth sync." }] },
        { id: 12, title: "11. Conclusion & Q&A", lead: "<strong>Fast, Grounded, Accessible</strong> student software puts cognitive clarity above cloud complexity.", theme: "ink", showTape: true, notes: "Invite questions on cache/SQLite benchmarks and accessibility audit.", bullets: [{ head: "Key Takeaway", body: "Deterministic architecture delivers speed, privacy, and resilience." }, { head: "Submission", body: "Technical Research Essay (Dec 5) · Presentation (Dec 10)." }, { head: "References", body: "Kleppmann (2023), Morgan (2024), W3C WCAG 2.2, SUT Fall 2026 Audit." }] },
      ],
    },
  ];

  // --- 10. CHOICE BOARDS: 15 LEARNING ACTIVITIES ACROSS 5 COURSES (3 per course) ---
  const choiceBoards = [
    {
      id: "demo_choice_cs304",
      courseId: "CS-304",
      title: "CS-304 Computer Architecture Choice Board",
      createdAt: FALL_2026_BASE_TS,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
      grid: [
        { id: "cb_cs1", category: "Visual", tag: "DIAGRAM", title: "MESI Coherence State Machine", desc: "Map all BusRd/BusRdX transitions and highlight silent E->M upgrades.", color: "#dbeafe", done: true },
        { id: "cb_cs2", category: "Hands-On", tag: "SIMULATOR", title: "2-Bit Branch Predictor Trace", desc: "Test taken/not-taken loop accuracy in CPU Simulator Build.", color: "#dcfce7", done: false },
        { id: "cb_cs3", category: "Analysis", tag: "BENCHMARK", title: "False Sharing Cache Padding Lab", desc: "Measure miss reduction when aligning shared counters to 64B.", color: "#fef3c7", done: false },
      ],
      surveyResponses: [],
    },
    {
      id: "demo_choice_math240",
      courseId: "MATH-240",
      title: "MATH-240 Linear Algebra Choice Board",
      createdAt: FALL_2026_BASE_TS,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
      grid: [
        { id: "cb_ma1", category: "Proof", tag: "THEORY", title: "Eigenspace Basis Verification", desc: "Prove orthogonal eigenvectors for distinct symmetric eigenvalues.", color: "#dbeafe", done: true },
        { id: "cb_ma2", category: "Coding", tag: "SVD LAB", title: "Rank-k Image Compression Notebook", desc: "Plot Frobenius error vs k across k = 5, 20, 50 singular values.", color: "#dcfce7", done: false },
        { id: "cb_ma3", category: "Applied", tag: "GEOMETRY", title: "3D Matrix Transformation Visualizer", desc: "Animate shear, rotation, and projection determinants.", color: "#f3e8ff", done: false },
      ],
      surveyResponses: [],
    },
    {
      id: "demo_choice_phys210",
      courseId: "PHYS-210",
      title: "PHYS-210 Electromagnetism Choice Board",
      createdAt: FALL_2026_BASE_TS,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
      grid: [
        { id: "cb_ph1", category: "Lab Prep", tag: "EXPERIMENT", title: "Helmholtz Axial Field Curve Fit", desc: "Overlay Biot-Savart analytical curve on Hall probe readings.", color: "#fef3c7", done: false },
        { id: "cb_ph2", category: "Circuits", tag: "PHASORS", title: "Driven RLC Resonance Sweep", desc: "Derive Q-factor and phase angle zero-crossing at omega_0.", color: "#dbeafe", done: false },
        { id: "cb_ph3", category: "Concept", tag: "SYNTHESIS", title: "Maxwell Differential Cheat Sheet", desc: "Connect integral flux laws to divergence & curl forms.", color: "#fee2e2", done: true },
      ],
      surveyResponses: [],
    },
    {
      id: "demo_choice_eng205",
      courseId: "ENG-205",
      title: "ENG-205 Technical Writing Choice Board",
      createdAt: FALL_2026_BASE_TS,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
      grid: [
        { id: "cb_en1", category: "Editing", tag: "CLARITY", title: "Passive-to-Active Revision Sprint", desc: "Refactor 10 nominalized paragraphs in Technical Research Essay.", color: "#f3e8ff", done: true },
        { id: "cb_en2", category: "Visual", tag: "SLIDES", title: "Assertion-Evidence Headline Audit", desc: "Verify each of the 12 Research Presentation slides leads with a claim.", color: "#ffedd5", done: false },
        { id: "cb_en3", category: "Citations", tag: "IEEE", title: "Benchmark Verification Appendix", desc: "Cross-check p50/p95 citations and IEEE reference formatting.", color: "#dcfce7", done: true },
      ],
      surveyResponses: [],
    },
    {
      id: "demo_choice_des310",
      courseId: "DES-310",
      title: "DES-310 Universal Design Choice Board",
      createdAt: FALL_2026_BASE_TS,
      updatedAt: FALL_2026_BASE_TS,
      isDemo: true,
      grid: [
        { id: "cb_de1", category: "Audit", tag: "WCAG 2.2", title: "Contrast & Touch-Target Check", desc: "Verify 4.5:1 text contrast and 24×24px minimum target sizing.", color: "#fce7f3", done: true },
        { id: "cb_de2", category: "Hardware", tag: "PROTOTYPE", title: "Tactile Dial Index Mockup", desc: "Document rotary detent force and raised embossing specs.", color: "#dbeafe", done: false },
        { id: "cb_de3", category: "Portfolio", tag: "CASE STUDY", title: "Screen Reader Transcript Curation", desc: "Embed annotated NVDA walkthrough into Universal Design Portfolio.", color: "#dcfce7", done: false },
      ],
      surveyResponses: [],
    },
  ];

  // --- 11. UDL LESSON / STUDY PLANS (5 course study plans matching 17-week timeline) ---
  const lessonPlans = courses.map((c, idx) => ({
    id: `demo_lplan_${c.id.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
    courseId: c.id,
    title: `${c.code} Fall 2026 Mastery Plan (${c.instructor})`,
    objectives: [
      `Complete all active deliverables ahead of ${exams[idx].dateLabel} final exam`,
      `Maintain >= 85% readiness across ${c.code} flashcards and study guide`,
    ],
    materials: [`${c.code} Study Guide`, `${c.code} 30-Card Mastery Deck`, `${c.code} Knowledge Base Folder`],
    activities: [
      { id: `${c.id}_act1`, title: `Weekly Lecture Review (${c.days.join("/")} ${c.time})`, start: "Weeks 1–14", duration: "14w", category: "Lecture", done: true },
      { id: `${c.id}_act2`, title: featuredAssignments[idx * 2].title, start: `Due ${featuredAssignments[idx * 2].dueLabel}`, duration: "1w", category: "Deliverable", done: featuredAssignments[idx * 2].progress === 100 },
      { id: `${c.id}_act3`, title: featuredAssignments[idx * 2 + 1].title, start: `Due ${featuredAssignments[idx * 2 + 1].dueLabel}`, duration: "2w", category: "Project", done: false },
      { id: `${c.id}_act4`, title: `${exams[idx].title} (${exams[idx].dateLabel} ${exams[idx].time})`, start: "Week 17", duration: "1w", category: "Final Exam", done: false },
    ],
    createdAt: FALL_2026_BASE_TS,
    updatedAt: FALL_2026_BASE_TS,
    isDemo: true,
  }));

  // --- 12. 30 STUDY SESSIONS (6 per course) ---
  const studySessions: any[] = [];
  let ssIdx = 1;
  courses.forEach((c, ci) => {
    for (let j = 0; j < 6; j++) {
      studySessions.push({
        id: `demo_session_${ssIdx++}`,
        courseId: c.id,
        deckId: `demo_deck_${c.id.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
        durationSeconds: (35 + j * 10 + ci * 5) * 60,
        score: Math.min(98, Math.round(c.currentGrade - 4 + j * 1.5)),
        notes: `${c.code} focused block #${j + 1}: reviewed lecture concepts & problem set practice.`,
        createdAt: FALL_2026_BASE_TS - (18 - j * 3) * 86400000 - ci * 3600000,
        isDemo: true,
      });
    }
  }); // 30 study sessions!

  // --- 13. 25 CLASSMATES ---
  const peerNames = [
    ["Maya Lin", "maya.lin", "Computer Science & Engineering", "Junior"],
    ["Marcus Vance", "marcus.dev", "Computer Engineering", "Sophomore"],
    ["Chloe Park", "chloe.studio", "Industrial & Universal Design", "Sophomore"],
    ["Liam O'Connor", "liam.circuits", "Electrical Engineering", "Junior"],
    ["Priya Nair", "priya.math", "Applied Mathematics", "Sophomore"],
    ["Noah Kim", "noah.kernel", "Computer Science", "Sophomore"],
    ["Sofia Morales", "sofia.ux", "Human-Centered Design", "Junior"],
    ["Ethan Wright", "ethan.phys", "Engineering Physics", "Sophomore"],
    ["Hannah Cho", "hannah.docs", "Technical Communication", "Junior"],
    ["Daniel Okafor", "daniel.riscv", "Computer Engineering", "Sophomore"],
    ["Zoe Bennett", "zoe.eigen", "Mathematics & CS", "Sophomore"],
    ["Lucas Silva", "lucas.emag", "Electrical Engineering", "Sophomore"],
    ["Aria Patel", "aria.design", "Universal Design", "Senior"],
    ["Caleb Brooks", "caleb.build", "Computer Science", "Sophomore"],
    ["Elena Novak", "elena.tech", "Technical Writing", "Junior"],
    ["Owen Gallagher", "owen.lab", "Applied Physics", "Sophomore"],
    ["Nadia Hassan", "nadia.ai", "Computer Science", "Junior"],
    ["Ryan Cho", "ryan.svd", "Data Engineering", "Sophomore"],
    ["Grace Alvarez", "grace.a11y", "Accessibility Engineering", "Junior"],
    ["Mateo Cruz", "mateo.fpga", "Computer Architecture Lab", "Senior"],
    ["Claire Foster", "claire.notes", "Scientific Communication", "Sophomore"],
    ["Julian Ross", "julian.maxwell", "Electrical & Computer Eng.", "Sophomore"],
    ["Tessa Young", "tessa.cad", "Product Design", "Junior"],
    ["Samuel Adeyemi", "sam.systems", "Computer Science", "Sophomore"],
    ["Rachel Price", "rachel.linalg", "Mathematics", "Sophomore"],
  ];
  const classmates: SimClassmate[] = peerNames.map(([name, handle, major, year], idx) => ({
    id: `demo_peer_${idx + 1}`,
    name,
    handle,
    major,
    year,
    avatar: [
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=150&q=80",
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=150&q=80",
      "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&w=150&q=80",
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80",
    ][idx % 4],
    sharedCourses: [courses[idx % 5].code, courses[(idx + 1) % 5].code],
    bio: `${year} in ${major} at Solaris University of Technology.`,
    isDemo: true,
  }));

  // --- 14. 20 ANNOUNCEMENTS (4 per course) ---
  const announcements: SimAnnouncement[] = [];
  let annIdx = 1;
  courses.forEach((c, ci) => {
    const msgs: Array<[string, string, "normal" | "high", string]> = [
      [`${c.code} Office Hours Extended for Finals Prep`, `${c.instructor} added extra drop-in blocks ahead of ${exams[ci].dateLabel} exam week.`, "high" as const, "2h ago"],
      [`${c.code} Practice Packet & Rubric Posted`, `Review key worked examples in the Knowledge Base before submitting remaining coursework.`, "normal" as const, "1d ago"],
      [`${c.code} Lab Section Room Reminder`, `All scheduled ${c.days.join("/")} meetings continue in ${c.location} through Dec 11.`, "normal" as const, "3d ago"],
      [`${c.code} Final Exam Format Confirmed`, `Duration 120 minutes in ${exams[ci].location} (${exams[ci].dateLabel}, ${exams[ci].time}), worth ${exams[ci].weight}%.`, "high" as const, "5d ago"],
    ];
    msgs.forEach(([title, body, priority, timeLabel]) => {
      announcements.push({
        id: `demo_ann_${annIdx++}`,
        courseId: c.id,
        author: c.instructor,
        title,
        body,
        timeLabel,
        priority,
        isDemo: true,
      });
    });
  }); // 20 announcements!

  // --- 15. 25 MIND FEED POSTS (5 per course: hybrid announcements + peer study notes) ---
  const feedStories: SimFeedStory[] = courses.map((c, idx) => ({
    id: `demo_story_${idx + 1}`,
    courseId: c.id,
    user: classmates[idx].handle,
    avatar: classmates[idx].avatar,
    img: [
      "https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=700&q=80",
      "https://images.unsplash.com/photo-1509228468518-180dd4864904?auto=format&fit=crop&w=700&q=80",
      "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=700&q=80",
      "https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=700&q=80",
      "https://images.unsplash.com/photo-1586717791821-3f44a563fa4c?auto=format&fit=crop&w=700&q=80",
    ][idx],
    caption: `${c.code} study sprint at SUT — ${featuredAssignments[idx * 2].title} due ${featuredAssignments[idx * 2].dueLabel}!`,
    isDemo: true,
  }));

  const feedImages: Record<string, string> = {
    "CS-304": "https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=900&q=80",
    "MATH-240": "https://images.unsplash.com/photo-1509228468518-180dd4864904?auto=format&fit=crop&w=900&q=80",
    "PHYS-210": "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=80",
    "ENG-205": "https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=900&q=80",
    "DES-310": "https://images.unsplash.com/photo-1586717791821-3f44a563fa4c?auto=format&fit=crop&w=900&q=80",
  };

  const feedPosts: SimFeedPost[] = [];
  let fpIdx = 1;
  const feedTemplates: Record<string, Array<{ user: string; name: string; kind: SimFeedPost["kind"]; loc: string; time: string; likes: number; saved: boolean; caption: string; comments: Array<{ user: string; text: string }> }>> = {
    "CS-304": [
      { user: "alex.rivera", name: "Alex Rivera", kind: "note", loc: "SUT • Technology 204", time: "42 MINS AGO", likes: 128, saved: true, caption: "### Cache Coherence Notes ✨\nModeled **MESI protocol** transitions for **CS-304** (Quiz due Nov 30):\n- `Exclusive` silent upgrade cuts bus traffic by **18%**\n- Padded ring-buffer counters to 64B to kill false sharing\n#CS304 #ComputerArchitecture #SUT", comments: [{ user: "marcus.dev", text: "Super clean state transition table!" }] },
      { user: "dr.ryanchen", name: "Dr. Ryan Chen", kind: "announcement", loc: "Technology 204 • Faculty Notice", time: "2 HOURS AGO", likes: 84, saved: false, caption: "### CS-304 Simulator Checkpoints\nBring cycle-accurate forwarding traces for **CPU Simulator Build** (Dec 3). Final exam confirmed for **Dec 14 at 9:00 AM** (30% weight).\n#CS304 #Announcement", comments: [{ user: "noah.kernel", text: "Thanks Dr. Chen — forwarding unit passes all stalls!" }] },
      { user: "daniel.riscv", name: "Daniel Okafor", kind: "lab", loc: "SUT Systems Lab", time: "5 HOURS AGO", likes: 62, saved: false, caption: "Comparing **2-bit saturating** vs **gshare** predictors on the CS-304 RISC-V test suite — 93.4% branch accuracy!\n#CS304 #Pipelining", comments: [] },
      { user: "noah.kernel", name: "Noah Kim", kind: "discussion", loc: "Engineering Commons", time: "1 DAY AGO", likes: 49, saved: true, caption: "Reminder: VIPT L1 caches keep index + offset bits inside the 4 KB page offset so TLB lookup runs in parallel.\n#CS304 #VirtualMemory", comments: [] },
      { user: "mateo.fpga", name: "Mateo Cruz", kind: "note", loc: "Technology 216", time: "2 DAYS AGO", likes: 71, saved: false, caption: "Scored **92/100** tips recap for Pipelining Labs: isolate EX/MEM stall signals before adding store-to-load bypass.\n#CS304 #LabNotes", comments: [] },
    ],
    "MATH-240": [
      { user: "maya.lin", name: "Maya Lin", kind: "note", loc: "SUT • Science 108", time: "1 HOUR AGO", likes: 112, saved: true, caption: "### SVD & Spectral Theorem Recap\nPrepping for **Matrix Transformation Project** (Dec 7):\n- Symmetric matrices always yield orthogonal eigenvectors\n- Top-25 singular values retain **94% image energy**\n#MATH240 #LinearAlgebra", comments: [{ user: "alex.rivera", text: "Checking rank-k Frobenius bounds right now!" }] },
      { user: "prof.ebrooks", name: "Prof. Elena Brooks", kind: "announcement", loc: "Science 108 • Official", time: "4 HOURS AGO", likes: 96, saved: false, caption: "### Eigenvector Worksheet Graded & Final Details\nExcellent work on characteristic polynomial proofs! Final Exam is **Dec 15 at 11:00 AM** in Science 108 (25%).\n#MATH240 #Finals2026", comments: [] },
      { user: "priya.math", name: "Priya Nair", kind: "note", loc: "SUT Library West", time: "9 HOURS AGO", likes: 54, saved: false, caption: "Quick check: always pick pivot columns from the **original matrix A**, not the RREF matrix R, when building a basis for C(A).\n#MATH240 #Subspaces", comments: [] },
      { user: "zoe.eigen", name: "Zoe Bennett", kind: "discussion", loc: "Science Atrium", time: "1 DAY AGO", likes: 47, saved: false, caption: "Householder QR avoids squaring the condition number κ(A) compared to A^T A normal equations.\n#MATH240 #NumericalLinearAlgebra", comments: [] },
      { user: "ryan.svd", name: "Ryan Cho", kind: "lab", loc: "Data Studio B", time: "2 DAYS AGO", likes: 65, saved: true, caption: "Finished QR orthogonalization unit tests — Q^T Q error < 1e-14 across 500x500 ill-conditioned matrices.\n#MATH240 #Python", comments: [] },
    ],
    "PHYS-210": [
      { user: "alex.rivera", name: "Alex Rivera", kind: "lab", loc: "Science Lab 310", time: "3 HOURS AGO", likes: 73, saved: true, caption: "### Magnetic Field Lab Calibration\nMeasured Helmholtz coil spacing `d = R` with Hall probe — flat plateau within **0.8%** across central 4 cm.\nStill need to finish error bars before **Dec 4**!\n#PHYS210 #Electromagnetism", comments: [{ user: "liam.circuits", text: "Watch the probe zero-offset thermal drift!" }] },
      { user: "dr.mpatel", name: "Dr. Marcus Patel", kind: "announcement", loc: "Science Lab 310 • Notice", time: "6 HOURS AGO", likes: 89, saved: true, caption: "### Circuit Analysis Report & Final Exam Briefing\nRLC impedance sweep datasets unlocked for **Dec 8**. Final exam carries **30% weight** on **Dec 16 at 9:00 AM** — review Faraday & Maxwell curl equations early.\n#PHYS210 #Announcement", comments: [] },
      { user: "liam.circuits", name: "Liam O'Connor", kind: "note", loc: "Electronics Bench 4", time: "12 HOURS AGO", likes: 58, saved: false, caption: "RLC mnemonic: inductive voltage leads current (+90°, `jωL`), capacitive lags (-90°, `1/jωC`); at `ω_0 = 1/√LC`, impedance is purely resistive!\n#PHYS210 #RLC", comments: [] },
      { user: "ethan.phys", name: "Ethan Wright", kind: "discussion", loc: "Physics Study Lounge", time: "1 DAY AGO", likes: 41, saved: false, caption: "Why displacement current `ε_0 ∂E/∂t` completes Ampere's Law between capacitor plates and predicts `c = 1/√(μ_0 ε_0)`.\n#PHYS210 #Maxwell", comments: [] },
      { user: "julian.maxwell", name: "Julian Ross", kind: "note", loc: "Science Lab 310", time: "3 DAYS AGO", likes: 52, saved: false, caption: "Worked all 6 Gauss's Law symmetry cases (wire, cylinder, slab, sphere) — key is keeping E parallel or perpendicular to dA.\n#PHYS210 #Electrostatics", comments: [] },
    ],
    "ENG-205": [
      { user: "alex.rivera", name: "Alex Rivera", kind: "note", loc: "Humanities 105", time: "55 MINS AGO", likes: 91, saved: true, caption: "### Essay → 12-Slide Deck Complete!\nDrafted **Technical Research Essay** (80% done, due Dec 5) and mapped the 12-slide Assertion-Evidence walkthrough for **Dec 10**.\n#ENG205 #TechnicalWriting #SUT", comments: [{ user: "hannah.docs", text: "Loved the BLUF metric table on slide 6!" }] },
      { user: "prof.smorgan", name: "Prof. Sarah Morgan", kind: "announcement", loc: "Humanities 105 • Faculty", time: "5 HOURS AGO", likes: 77, saved: false, caption: "### ENG-205 Peer Polish & Final Schedule\nTighten passive constructions and check IEEE reference order before Dec 5. Final exam is **Dec 17 at 1:00 PM** (20%).\n#ENG205 #Documentation", comments: [] },
      { user: "hannah.docs", name: "Hannah Cho", kind: "note", loc: "Writing Center", time: "8 HOURS AGO", likes: 64, saved: false, caption: "Pro editing pass: search your draft for *-tion* and *-ment* endings to turn buried nominalizations back into crisp active verbs.\n#ENG205 #Clarity", comments: [] },
      { user: "elena.tech", name: "Elena Novak", kind: "discussion", loc: "Humanities Courtyard", time: "1 DAY AGO", likes: 46, saved: false, caption: "Every chart caption should tell the reader the conclusion directly, not just repeat the axis labels.\n#ENG205 #DataViz", comments: [] },
      { user: "claire.notes", name: "Claire Foster", kind: "note", loc: "Campus Cafe", time: "2 DAYS AGO", likes: 53, saved: false, caption: "ADR 1-page templates saved our capstone team three hours of Slack debates.\n#ENG205 #EngineeringDocs", comments: [] },
    ],
    "DES-310": [
      { user: "chloe.studio", name: "Chloe Park", kind: "lab", loc: "Design Studio 401", time: "30 MINS AGO", likes: 118, saved: true, caption: "### Tactile Multimeter Prototype Critique\nAdded a **raised index pip** and 24mm physical rotary detents for **Accessible Product Design** (due Dec 9) — zero visual ambiguity under blindfold test!\n#DES310 #UniversalDesign", comments: [{ user: "alex.rivera", text: "Paired that with WCAG 4.5:1 backlit OLED specs!" }] },
      { user: "prof.mthompson", name: "Prof. Maya Thompson", kind: "announcement", loc: "Design Studio 401 • Jury", time: "3 HOURS AGO", likes: 82, saved: true, caption: "### Universal Design Portfolio & Final Review\nFinal jury reviews take place **Dec 18 at 10:00 AM** in Design Studio 401 (25%). Include full NVDA/VoiceOver transcripts in your **Dec 16** portfolio.\n#DES310 #Accessibility", comments: [] },
      { user: "sofia.ux", name: "Sofia Morales", kind: "note", loc: "Design Studio 401", time: "7 HOURS AGO", likes: 69, saved: false, caption: "WCAG 2.2 check: focus indicators must maintain **3:1 non-text contrast** and never disappear underneath sticky headers.\n#DES310 #WCAG22", comments: [] },
      { user: "grace.a11y", name: "Grace Alvarez", kind: "discussion", loc: "Adaptive Tech Lab", time: "1 DAY AGO", likes: 74, saved: false, caption: "Use roving tabindex (`0` on active, `-1` on siblings) inside toolbars so keyboard users can tab past whole groups cleanly.\n#DES310 #ARIA", comments: [] },
      { user: "tessa.cad", name: "Tessa Young", kind: "lab", loc: "FabLab Desk 2", time: "2 DAYS AGO", likes: 61, saved: false, caption: "Laser-etched Braille & grooved grip textures ready for Friday studio pin-up.\n#DES310 #Ergonomics", comments: [] },
    ],
  };

  for (const c of courses) {
    for (const item of feedTemplates[c.id]) {
      feedPosts.push({
        id: `demo_post_${fpIdx++}`,
        courseId: c.id,
        user: item.user,
        authorName: item.name,
        location: item.loc,
        avatar: item.user === "alex.rivera" ? studentProfile.avatar : (classmates.find((p) => p.handle === item.user)?.avatar || classmates[fpIdx % 25].avatar),
        image: feedImages[c.id],
        likes: item.likes,
        liked: item.likes > 100,
        saved: item.saved,
        kind: item.kind,
        caption: item.caption,
        time: item.time,
        comments: item.comments,
        isDemo: true,
      });
    }
  } // 25 Mind Feed posts!

  // --- 16. 50 NOTIFICATIONS (10 per course) ---
  const notifications: SimNotification[] = [];
  let nfIdx = 1;
  courses.forEach((c, ci) => {
    const a1 = featuredAssignments[ci * 2];
    const a2 = featuredAssignments[ci * 2 + 1];
    const g1 = featuredGrades[ci * 2];
    const g2 = featuredGrades[ci * 2 + 1];
    const ex = exams[ci];
    const items: Array<[SimNotification["kind"], string, string, string, boolean]> = [
      ["deadline", `Upcoming: ${a1.title}`, `Due ${a1.dueLabel} · ${a1.progress}% complete`, "25m ago", false],
      ["deadline", `Milestone Due ${a2.dueLabel}`, `${a2.title} (${a2.status.replace("_", " ")})`, "1h ago", false],
      ["grade", `Grade Published: ${g2.title}`, `${g2.score}/${g2.maxScore} (${g2.percentage}%) · ${c.instructor}`, "3h ago", false],
      ["announcement", `${c.code} Instructor Announcement`, announcements[ci * 4].title, "4h ago", false],
      ["exam", `Final Exam Room Confirmed`, `${ex.title} on ${ex.dateLabel} at ${ex.time} (${ex.location})`, "6h ago", true],
      ["peer", `Classmate Study Note in ${c.code}`, `${classmates[ci].name} shared updated notes in Mind Feed`, "9h ago", true],
      ["grade", `Grade Published: ${g1.title}`, `${g1.score}/${g1.maxScore} (${g1.percentage}%)`, "1d ago", true],
      ["announcement", `${c.code} Practice Packet Added`, `New study materials indexed in Knowledge Base`, "2d ago", true],
      ["peer", `Study Group Session Scheduled`, `${c.code} review block at SUT Engineering Library`, "3d ago", true],
      ["exam", `${c.code} Final Preparation Check`, `Current exam prep: ${ex.preparation}% (${ex.weight}% weight)`, "4d ago", true],
    ];
    for (const [kind, title, detail, timeLabel, read] of items) {
      notifications.push({
        id: `demo_notif_${nfIdx++}`,
        courseId: c.id,
        kind,
        title,
        detail,
        timeLabel,
        read,
        isDemo: true,
      });
    }
  }); // 50 notifications!

  // --- 17. 20 TEACHER FEEDBACK ITEMS (4 per course) ---
  const teacherFeedback: SimTeacherFeedback[] = [];
  let tfIdx = 1;
  const feedbackComments: Record<string, Array<[string, string, string, string]>> = {
    "CS-304": [
      ["Processor Architecture Quiz", "18/20", "Strong grasp of RISC-V immediate encoding; review load-use forwarding edge cases.", "Oct 18"],
      ["Pipelining Laboratory", "92/100", "Clean stall detection logic. Adding forwarding paths reduced CPI from 1.68 to 1.24.", "Nov 2"],
      ["Set-Associative Cache Trace", "89/100", "Accurate LRU trace simulation across 4-way sets.", "Nov 16"],
      ["ALU & Datapath Design", "86/100", "Verify overflow flag behavior on signed SLT comparisons.", "Sep 28"],
    ],
    "MATH-240": [
      ["Matrix Operations", "48/50", "Exemplary LU pivot bookkeeping and crisp block matrix proofs.", "Oct 9"],
      ["Linear Algebra Midterm", "94/100", "Top quartile score — spotless nullspace and basis derivations.", "Oct 24"],
      ["Orthogonal Projections Lab", "94/100", "Clean Gram-Schmidt residual plot confirming numerical orthogonality.", "Nov 7"],
      ["Inner Product Spaces Set", "47/50", "Rigorous adjoint identity proof; clarify domain symmetry on #4.", "Nov 21"],
    ],
    "PHYS-210": [
      ["Electric Fields Quiz", "16/20", "Correct Gaussian flux setup; watch cylindrical radial sign conventions.", "Oct 10"],
      ["Electromagnetism Midterm", "84/100", "Solid Biot-Savart integration; allocate extra practice to Faraday induced E-fields.", "Oct 25"],
      ["Dielectric Capacitor Bench", "84/100", "Well-documented uncertainty bounds on dielectric permittivity fit.", "Nov 8"],
      ["Faraday Induction Experiment", "83/100", "Clear scope captures; double-check coil turn calibration factor.", "Nov 22"],
    ],
    "ENG-205": [
      ["Research Proposal", "48/50", "Compelling engineering problem framing and tightly scoped research questions.", "Oct 11"],
      ["Technical Documentation", "96/100", "Publication-grade ADR structure, crisp diagrams, and unambiguous error taxonomy.", "Nov 9"],
      ["Usability Audit Report", "95/100", "Actionable severity triage directly tied to observed user friction.", "Oct 25"],
      ["Peer Editing Workshop II", "48/50", "Constructive macro-level revisions helped peers cut jargon significantly.", "Nov 22"],
    ],
    "DES-310": [
      ["Accessibility Analysis", "92/100", "Thorough keyboard focus-order trace and WCAG 2.2 contrast table.", "Oct 12"],
      ["Design Concept Review", "90/100", "Strong tactile multimeter form factor; refine rotary grip spacing next iteration.", "Nov 8"],
      ["Color Contrast & Type Lab", "94/100", "Deuteranopia simulation passes cleanly with 7:1 dark-surface contrast.", "Sep 28"],
      ["Multimodal Feedback Prototype", "92/100", "Auditory earcons pair intuitively with visual alert hierarchy.", "Nov 23"],
    ],
  };
  for (const c of courses) {
    for (const [assignmentTitle, scoreLabel, comment, dateLabel] of feedbackComments[c.id]) {
      teacherFeedback.push({
        id: `demo_fb_${tfIdx++}`,
        courseId: c.id,
        teacherName: c.instructor,
        assignmentTitle,
        scoreLabel,
        comment,
        dateLabel,
        isDemo: true,
      });
    }
  } // 20 teacher feedback items!

  // --- 18. 3 RESEARCH PROJECTS ---
  const researchProjects: SimResearchProject[] = [
    {
      id: "demo_proj_1",
      title: "Adaptive Multicore Cache Prefetching & Pipeline Simulator",
      courseId: "CS-304",
      advisor: "Dr. Ryan Chen",
      status: "Active Milestone",
      progress: 65,
      summary: "Cycle-accurate evaluation of MESI bus traffic and 2-bit stride prefetching across RISC-V workloads.",
      sourceIds: ["demo_src_1", "demo_src_2", "demo_src_3", "demo_src_4"],
      isDemo: true,
    },
    {
      id: "demo_proj_2",
      title: "SVD Compression & Electromagnetic Field Reconstruction",
      courseId: "MATH-240",
      advisor: "Prof. Elena Brooks",
      status: "Data Verification",
      progress: 72,
      summary: "Applying randomized low-rank SVD and Gram-Schmidt QR to compress Helmholtz magnetic field grids with <1% L2 error.",
      sourceIds: ["demo_src_6", "demo_src_7", "demo_src_9", "demo_src_11"],
      isDemo: true,
    },
    {
      id: "demo_proj_3",
      title: "Local-First Accessible Engineering Workbench",
      courseId: "ENG-205",
      advisor: "Prof. Sarah Morgan & Prof. Maya Thompson",
      status: "Draft & Prototype",
      progress: 78,
      summary: "Synthesizing local SQLite study tooling (ENG-205 essay) with WCAG 2.2 keyboard navigation and tactile hardware cues (DES-310).",
      sourceIds: ["demo_src_16", "demo_src_17", "demo_src_21", "demo_src_22", "demo_src_23"],
      isDemo: true,
    },
  ];

  // Build KB chunks cleanly without AI tokens
  const documentChunks: Array<{
    id: string;
    documentId: string;
    chunkIndex: number;
    content: string;
    metadata: any;
    tokenCount: number;
    createdAt: number;
  }> = [];
  for (const doc of kbDocuments) {
    documentChunks.push({
      id: `${doc.id}_chunk_0`,
      documentId: doc.id,
      chunkIndex: 0,
      content: `${doc.name}\n${doc.extractedText}`,
      metadata: {
        documentName: doc.name,
        courseId: doc.courseId,
        sectionHeading: doc.folder,
        pageNumber: 1,
        revision: 1,
        isDemo: true,
      },
      tokenCount: Math.ceil(doc.extractedText.length / 4),
      createdAt: doc.updatedAt,
    });
  }

  return {
    studentProfile,
    courses,
    teachers,
    classmates,
    assignments,
    tasks,
    exams,
    gradeRecords,
    plannerWeeks,
    calendarEvents,
    notes,
    researchSources,
    kbDocuments,
    documentChunks,
    flashcardDecks,
    flashcards,
    studyGuides,
    presentations,
    choiceBoards,
    lessonPlans,
    studySessions,
    announcements,
    feedStories,
    feedPosts,
    notifications,
    teacherFeedback,
    researchProjects,
  };
}
