# Campus and Department Model — Foundry Education Server

## Campuses
- `campuses`: id, organization_id, name, code, type (`physical|online|satellite|research`), address, timezone, contact_json, status.

## Departments
- `departments`: id, organization_id, campus_id, name, code, description, department_head_id, parent_department_id, contact_json, status.
- Includes circular reference prevention on parent-child department updates.
