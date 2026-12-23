# FOUNDRY APPLICATION DNA & ARCHITECTURAL SPECIFICATION

## 1. System Identity & Mission
**Foundry** is an intelligent, extensible, local-first academic and creative workspace platform. It is engineered around the principle of **User Data Sovereignty**:
- Students own their personal creative space, notes, AI interactions, and study artifacts.
- Educational institutions maintain authoritative governance over official enrollment, accredited curriculum, submitted assignments, certified grades, and attendance.

---

## 2. Platform Core Architecture & Separation of Concerns

```text
+----------------------------------------------------------------------------------------------------+
|                                    FOUNDRY SCHOOL ECOSYSTEM                                        |
+----------------------------------------------------------------------------------------------------+
                                                  │
                 ┌────────────────────────────────┴────────────────────────────────┐
                 ▼                                                                 ▼
   FOUNDRY 1.1 CLIENT (STUDENT)                                       FOUNDRY EDUCATION SERVER
   (Local-First Workspace & Studios)                                  (Authoritative Academic Platform)
   ---------------------------------                                  ---------------------------------
   • Infinite Whiteboard (2D/3D Canvas)                               • Multi-Tenant Organization Directory
   • Education Studio & Research Studio                               • Official Student & Educator Accounts
   • Local Ollama Intelligence Engine                                 • Authoritative Course Catalog & Sections
   • Application Registry & Window Manager                            • Assignment Intake & Receipt Generation
   • 141+ AI Tool Execution Engine                                    • Certified Gradebook & Publication
   • Local SQLite Authority (Personal)                                • Attendance & Academic Feedback
   • Private notes, drafts, flashcards, RAG                           • Institutional Security & FERPA Audit Logs
                 │                                                                 │
                 └───────────────────────────────┬─────────────────────────────────┘
                                                 │
                                                 ▼
                                     REST / OpenAPI 3.1 Contract
                                 (Bearer JWT + TLS 1.3 Transport)
```

---

## 3. The 10 Inviolable Rules of Foundry App DNA

1. **Strict Data Boundary**: Personal workspace artifacts (canvas drawings, private notes, local AI chat logs, custom flashcard decks, research hypotheses) are authoritative in local SQLite and **NEVER** transmitted to the Education Server without deliberate, explicit user submission.
2. **Authoritative School Records**: Official course metadata, class rosters, published grades, attendance records, and educator feedback are authoritative on the Education Server and cached read-only on student devices.
3. **No Insecure Authentication Shortcuts**: Session management requires cryptographic tokens, server-side status validation, rate limiting, and password hashing with salt.
4. **Server-Enforced Authorization (RBAC)**: Client roles are never trusted. The server strictly enforces institution isolation, educator course scoping, and student self-scoping.
5. **No Direct Database Access from Clients**: Frontends never connect directly to SQL/PostgreSQL databases; all access is gated by REST API endpoints.
6. **Local Ollama Priority**: The student client utilizes local Ollama for conversational intelligence; the Education Server does not perform unapproved cloud surveillance on student thought processes.
7. **Tamper-Evident Receipts**: Formally submitted student assignments generate cryptographic SHA-256 hashes ensuring non-repudiation.
8. **Draft vs Published Segregation**: Educator grades in draft status are strictly shielded from student views until officially published.
9. **Zero Microservice Premature Optimization**: The Education Server is designed as a modular monolith with clear service boundaries.
10. **Verified Connectivity**: Client-server connectivity is established via active `/health` handshakes and standardized OpenAPI 3.1 contracts.
