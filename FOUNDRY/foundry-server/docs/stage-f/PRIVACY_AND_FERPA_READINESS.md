# PRIVACY & FERPA READINESS
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Legal Disclaimer

> **IMPORTANT NOTICE**: This document describes the technical architecture, security controls, and data access safeguards implemented in the Foundry Education Server to support compliance with student privacy standards, including the Family Educational Rights and Privacy Act (FERPA) and the Children's Online Privacy Protection Act (COPPA). 
> 
> **This document does NOT constitute legal advice, nor does it represent a formal legal or regulatory compliance certification.** Institutional customers and educational agencies remain solely responsible for establishing compliant operational policies, obtaining necessary parental or student consent, and ensuring adherence to applicable federal, state, and local educational privacy regulations.

---

### 2. Core Privacy Architecture Principles

The Foundry Education Server is designed around four foundational privacy safeguards:

1. **Strict Data Segregation**: Institutional boundaries are cryptographically enforced across all data stores. No cross-tenant data leakage is permitted.
2. **Access Minimization & Role-Based Permissions**: Users receive the minimum level of access necessary to fulfill their educational role. Students access only their personal educational records; educators access only students enrolled in their assigned sections.
3. **Segregation of Directory Information and Protected Records**:
   - **Directory Information**: Basic identity attributes (name, institutional email, enrollment status, program of study) accessible to authorized campus members according to institutional policy.
   - **Protected Educational Records**: Coursework submissions, grades, gradebook entries, qualitative feedback, behavioral notes, and attendance records are strictly restricted to the individual student and their assigned educators/advisors.
4. **Authoritative Administrative Audit Trail**: All access, modification, export, or deletion of sensitive student records is immutably logged with timestamp, user ID, client IP address, and operation details.

---

### 3. Student Record Access Boundaries

| Record Category | Student Access | Assigned Educator Access | Unassigned Educator Access | Admin Access |
| :--- | :--- | :--- | :--- | :--- |
| **Personal Profile** | Read/Update (Self) | Read (Roster view) | No Access | Read/Update |
| **Course Submissions**| Read/Submit (Self) | Read / Evaluate | **No Access (403)** | Read / Audit |
| **Gradebook Entries** | Read (Self Only) | Read / Modify (Assigned Section)| **No Access (403)** | Read / Override |
| **Qualitative Feedback**| Read (Published Only)| Read / Author / Publish | **No Access (403)** | Read / Audit |
| **Attendance Records** | Read (Self Only) | Read / Record (Assigned Section)| **No Access (403)** | Read / Audit |
| **Assessment Answers** | Read Questions / Submit Attempts | Read / Author / Auto-Grade | **No Access (403)** | Read / Audit |
| **Audit Logs** | No Access | No Access | No Access | Read Only |

---

### 4. Technical Safeguards Supporting FERPA Alignment

#### A. Direct Grade Isolation
When a student queries `/api/v1/students/:id/grades`, the server ensures that the requested `id` strictly matches the authenticated student's user ID. Students cannot enumerate or retrieve grades belonging to peers.

#### B. Educator Section Assignment Verification
Educators cannot query rosters, grades, or submissions for courses they do not teach. The server enforces `sectionService.isEducatorAssigned`, preventing curious or unauthorized faculty from browsing student educational records across other departments or sections.

#### C. Concealment of Assessment Answer Keys
To ensure fair and uncompromised academic evaluation, question answer keys and scoring rubrics configured for manual release are withheld from API responses delivered to students until the educator explicitly publishes the results.

#### D. Data Retention & Deletion Workflows
Administrative endpoints support account anonymization, data export (JSON/CSV packages for student records), and controlled deactivation, allowing institutions to honor student records requests and data retention limits.
