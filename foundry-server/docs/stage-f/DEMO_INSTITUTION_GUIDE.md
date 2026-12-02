# DEMO INSTITUTION GUIDE
## Solaris University of Technology (`SUT`) Baseline Environment

### 1. Overview & Purpose

The Foundry Education Server includes a deterministic demo seeding engine (`src/database/seed/demo_seed.ts` and `reset_demo.ts`) that provisions realistic, interrelated institutional data for local testing, frontend integration, and integration validation.

The baseline environment models a comprehensive higher-education institution—**Solaris University of Technology**—along with a secondary tenant—**Northern Institute of Sciences**—to provide immediate validation of multi-tenant isolation.

---

### 2. Organizational & Academic Hierarchy

#### Primary Tenant: Solaris University of Technology
- **Organization ID**: `org_sut_01`
- **Institution Code**: `SUT`
- **Domain**: `example.test`
- **Campuses**: 
  - Main Campus (`cmp_main`, Metropolis)
  - Downtown Innovation Center (`cmp_downtown`)
- **Departments**:
  - Computer Science (`dept_cs`, Chair: Dr. Alan Turing)
  - Electrical Engineering (`dept_ee`, Chair: Dr. Nikola Tesla)
  - Mathematics (`dept_math`)
- **Academic Term**:
  - Fall 2026 (`term_fa26`, Status: `active`, Aug 24, 2026 – Dec 18, 2026)
- **Academic Programs**:
  - Bachelor of Science in Computer Science (`prog_bscs`, 120 credits)
- **Courses & Active Sections**:
  - `CS-101`: Introduction to Computer Science & Systems (Section `sec_cs101_a`, Educator: Prof. Chen)
  - `CS-201`: Data Structures & Algorithms (Section `sec_cs201_a`, Educator: Prof. Chen)
  - `EE-101`: Circuit Analysis & Digital Logic (Section `sec_ee101_a`, Educator: Prof. Smith)

#### Secondary Tenant: Northern Institute of Sciences
- **Organization ID**: `org_nis_01`
- **Institution Code**: `NIS`
- **Domain**: `example.test`
- Used across integration tests to verify that administrative tokens, educator queries, and student requests cannot breach tenant boundaries.

---

### 3. Pre-Seeded Demo Accounts & Credentials

| Role | Display Name | Email Address | Password | Identifiers |
| :--- | :--- | :--- | :--- | :--- |
| **System Admin** | Administrator SUT | `admin@example.test` | `AdminPassword123!` | User: `usr_adm_01`<br>Org: `org_sut_01` |
| **Primary Educator** | Prof. David Chen | `prof.chen@example.test` | `EducatorPassword123!` | User: `usr_edu_01`<br>Assigned: `sec_cs101_a`, `sec_cs201_a` |
| **Unassigned Educator**| Prof. Sarah Smith | `prof.smith@example.test` | `EducatorPassword123!` | User: `usr_edu_03`<br>Assigned: `sec_ee101_a` (Not CS-101) |
| **Sample Student 1** | Alex Rivera | `student.alex@example.test` | `StudentPassword123!` | User: `usr_stu_001`<br>Enrolled: `sec_cs101_a` |
| **Sample Student 2** | Jordan Lee | `student.jordan@example.test` | `StudentPassword123!` | User: `usr_stu_002`<br>Enrolled: `sec_cs101_a` |
| **Secondary Admin** | Administrator NIS | `admin@example.test` | `AdminPassword123!` | User: `usr_adm_nis`<br>Org: `org_nis_01` |

---

### 4. Deterministic Database Reset Procedure

To restore the server's database to the exact baseline state (erasing temporary submissions, newly created test entities, or corrupted state):

```bash
npm --prefix foundry-server run db:reset
```

#### Production Guardrail
The reset script inspects `process.env.SERVER_MODE` and `process.env.NODE_ENV`. If `SERVER_MODE=production` or `NODE_ENV=production`, the command terminates immediately with exit code 1:
```text
[FATAL] Database reset is permanently prohibited in production mode.
```
This safeguards production installations from accidental state destruction.
