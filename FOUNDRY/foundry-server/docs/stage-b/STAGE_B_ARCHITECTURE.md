# Stage B Architecture — Foundry Education Server

## Overview
Stage B extends the Foundry Education Server (`FOUNDRY-SERVER`) with comprehensive institution governance, multi-campus management, hierarchical departments, extended student and educator lifecycle operations, administrative scopes, institutional policies, and an Administration Portal API.

## Core Architectural Modules Added in Stage B
- **Campus Service & Routes**: Physical and virtual campus records tied to institutions.
- **Department Service & Routes**: Hierarchical departments with circular reference prevention.
- **Administrator Service & Routes**: Administrator profiles and permission grants.
- **Policy Service & Routes**: Academic, AI, and Privacy configuration governance.
- **Admin Portal API (`/api/v1/admin/*`)**: Aggregated institution metrics, user management, and system health.
- **Multi-Tenant Isolation**: Verified strict organization boundaries between primary institution (SUT / Foundry Academy) and secondary test institution (Nexus NIS).
