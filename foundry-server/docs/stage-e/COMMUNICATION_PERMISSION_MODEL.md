# Foundry Education Server — Stage E Communication Permission Model

## Role & Ownership Matrix

| Domain | `institution_admin` | `educator` | `student` | `system_auditor` |
|---|---|---|---|---|
| Attendance | Full org read/write & reports | Assigned sections only | Own `is_published=1` records only | Org read & reports |
| Learning Materials | Full org read/write | Assigned sections write/publish | Enrolled + `published` only | Read metadata |
| Educational Media | Full org read/write | Assigned sections register/publish | Enrolled + `published` only | Read metadata |
| Announcements | All scopes (incl. institution) | Section/program/dept only (assigned) | Published + eligible scope + active | Read org list |
| Calendar | Full org read/write | Assigned sections & manual events | Enrolled sections + institution + self | Read org calendar |
| Messaging | Participant-scoped | Participant-scoped | Participant-scoped; peer DM gated by policy | Forbidden unless participant |
| Discussions | Full org moderate/lock | Assigned sections create/lock/moderate | Enrolled + non-draft view/post (if open) | Read |
| Notifications | Own inbox + dispatch | Dispatch + own inbox | Own inbox & preferences only | Own inbox |
| Support Appointments | Full org scheduling/confirm | Assigned provider access only | Own appointments (`providerNotesPrivate` stripped) | Forbidden on sensitive details |
| Sync & Diagnostics | Full org sync + diagnostics | Assigned sections sync | Enrolled sections + own events + revocations | Sync + diagnostics |

All routes enforce `organization_id` tenant boundaries derived exclusively from the verified JWT session (`req.user.organizationId`).
