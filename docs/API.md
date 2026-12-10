# VIRTUAL COMPANY — API Reference

Base URL: `/api` · Auth: `Authorization: Bearer <token>` (from `POST /auth/login`).
Interactive docs: `/api/docs` (Swagger).

## Auth
| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/auth/login` | — | `{email, password}` → `{access_token, role, display_name}` |
| GET | `/auth/me` | any | current profile + permissions |

## Dashboard / World
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/overview` | any | employees, tasks by status, projects, approvals, activity feed |
| GET | `/world` | any | floors, departments, employees + desk_position + live task (3D feed) |
| GET | `/health` | — | liveness + config flags |

## Organization
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/departments` | any | departments with employees, floor mapping |
| GET | `/employees` | any | filters: `department_id, status, q` |
| GET | `/employees/{id}` | any | full agent config + recent tasks + direct reports |
| PATCH | `/employees/{id}/status` | **owner** | override status (available/busy/offline/needs_intervention) |
| GET | `/projects` · POST (manager+) | | project CRUD-lite |
| GET | `/projects/{id}` | any | project + tasks |

## Tasks (status machine enforced)
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/tasks` | any | filters: `status, priority, project_id, assignee_employee_id, overdue, q` |
| POST | `/tasks` | any | create (Pending/Assigned); `depends_on[]` supported |
| GET | `/tasks/{id}` | any | + comments + events (execution history) |
| PATCH | `/tasks/{id}` | assignee/manager/owner | status transitions, progress, result_summary |
| POST | `/tasks/{id}/comments` | any | comment |
| POST | `/tasks/{id}/dependencies` | manager+ | add dependency (cycle detection → 409) |
| POST | `/tasks/{id}/attachments` | any | file metadata registration |
| GET | `/tasks/{id}/events` | any | history |

**Rules:** `Completed` requires non-empty `result_summary` (422 otherwise); illegal transitions → 409; tasks with `requires_approval` cannot be completed by non-owner while an approval is pending.

## Approvals (human-in-the-loop)
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/approvals` | any | `?status=pending` |
| POST | `/approvals` | any | request approval (`task, policy, external_message, financial, record_delete, ledger`) |
| POST | `/approvals/{id}/decision` | **owner** | `{decision: approved\|rejected, note}` → propagates to task |

## AI Conversations
| Method | Path | Role | Description |
|---|---|---|---|
| GET/POST | `/conversations` | any | `kind: owner_ceo \| direct_employee \| group` |
| GET | `/conversations/{id}` | any | full message list |
| POST | `/conversations/{id}/messages` | any | send → agent replies; CEO **work orders** trigger the orchestration pipeline (PLAN→ASSIGN→EXECUTE→REVIEW→REPORT) |

## Memory & RAG
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/memory/company` | any | shared memory; `is_policy` flagged |
| POST | `/memory/company` | any (policies: **owner**) | create/update; version increments |
| POST | `/memory/search` | any | RAG search — ACL filtered (restricted docs invisible to non-members) |
| GET/POST | `/memory/decisions` | any | decision history |

## Reports / Meetings
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/reports` · POST | any | generate from live aggregates (`tasks\|department\|project\|custom`) |
| GET | `/meetings` · POST | any | schedule with attendees |
| POST | `/meetings/{id}/minutes` | manager+ | save minutes |

## Governance
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/audit` | manager+ | append-only log, `?action=` filter |
| DELETE | `/audit/{id}` | — | **always 405** (immutable by design) |
| GET | `/settings` | any | AI provider status, security posture |
| PUT | `/settings/ai-provider` | **owner** | hot-switch provider+model (no rebuild; keys stay in env) |

## Error format
```json
{"detail": "Human readable message"}
```
`401` unauthorized · `403` RBAC/permission · `409` conflict/transition/duplicate-decision · `405` forbidden method · `422` validation/business rule.
