# VIRTUAL COMPANY — Software Architecture

A realistic 3D AI corporate simulation: a multi-floor company building navigable in the browser,
inhabited by 15 specialized AI-agent employees orchestrated under an owner (Supreme Manager).

## 1. High-Level Topology

```
┌──────────────────────────────────────────────────────────────────────────┐
│  FRONTEND (Next.js 15 · TypeScript · Tailwind · Zustand · R3F/Drei)      │
│                                                                          │
│  ┌─────────────────────┐   ┌──────────────────────────────────────────┐  │
│  │  Management Console │   │  3D World (react-three-fiber)            │  │
│  │  Dashboard/Pages    │   │  • 3 floors, WASD + pointer-lock         │  │
│  └─────────┬───────────┘   │  • Click-to-select employees            │  │
│            │ REST (fetch)  │  • GLB/GLTF swappable rigs + fallback   │  │
│            ▼               └───────────────┬──────────────────────────┘  │
│  ┌─────────────────────────────────────────┴──────────────────────────┐  │
│  │  API LAYER (FastAPI routers, JWT, RBAC)                            │  │
│  └───────┬──────────────┬───────────────┬──────────────┬──────────────┘  │
│          │              │               │              │                  │
│  ┌───────▼─────┐ ┌──────▼──────┐ ┌──────▼──────┐ ┌─────▼───────────────┐ │
│  │ Task System │ │ Agent       │ │ Memory &    │ │ Security: Audit Log │ │
│  │ Queue+Deps  │ │ Orchestration│ │ RAG Store  │ │ Approvals · RBAC    │ │
│  │ Retry/Budget│ │ (Agent Graph│ │ (company/  │ │ append-only         │ │
│  │ Human Gate  │ │  +LangGraph │ │  agent/    │ └─────────────────────┘ │
│  └───────┬─────┘ │  optional)  │ │  project)  │                         │
│          │       └──────┬──────┘ └──────┬─────┘                         │
│          │              │               │                               │
│  ┌───────▼──────────────▼───────────────▼─────────────────────────────┐ │
│  │  PERSISTENCE: SQLAlchemy 2 · Alembic · PostgreSQL (prod) /         │ │
│  │  SQLite (dev sandbox) — same models, DATABASE_URL switches driver │ │
│  └────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────┘

External (docker-compose only): Redis · Celery · Ollama · Supabase(opt) · n8n(opt)
```

## 2. Directory Layout

```
virtual-company/
├── README.md                  # تشغيل كامل (عربي + English)
├── .env.example               # بدون أي أسرار حقيقية
├── docker-compose.yml         # postgres, redis, celery, backend, frontend, ollama (opt)
├── docs/
│   ├── ARCHITECTURE.md        # هذا الملف
│   └── API.md                 # مرجع الـ API
├── backend/
│   ├── requirements.txt
│   ├── alembic.ini + alembic/
│   ├── seed.py                # بيانات Seed معلَّمة clearly as test data
│   ├── run_dev.py
│   ├── app/
│   │   ├── main.py            # FastAPI app factory, routers, CORS, health
│   │   ├── config.py          # pydantic-settings, all env switches
│   │   ├── db.py              # engine/session/Base, driver fallback
│   │   ├── security.py        # PBKDF2 hashing, JWT, RBAC dependencies
│   │   ├── models/            # SQLAlchemy models (split by domain)
│   │   │   ├── org.py         # Department, Employee, User, Role
│   │   │   ├── work.py        # Project, Task, deps, comments, events
│   │   │   ├── ai.py          # Conversations, Messages, ExecutionLog,
│   │   │   │                  #   AgentMessage (A2A), ProviderConfig
│   │   │   ├── memory.py      # Company/Agent/Project memory, Decision,
│   │   │   │                  #   KnowledgeDocument (RAG w/ permissions)
│   │   │   ├── governance.py  # Approval, AuditLog (append-only)
│   │   │   └── misc.py        # Meeting, Report, Settings
│   │   ├── schemas/           # Pydantic request/response models
│   │   ├── api/               # routers: auth, employees, departments,
│   │   │                      #   projects, tasks, approvals, conversations,
│   │   │                      #   meetings, reports, memory, audit, settings,
│   │   │                      #   overview(dashboard), world(3D feed)
│   │   ├── services/
│   │   │   ├── rbac.py        # permission checks, tool allow-lists
│   │   │   ├── task_queue.py  # queue + in-proc runner (dev) / Celery (prod)
│   │   │   ├── approvals.py   # human-in-the-loop gate
│   │   │   ├── audit.py       # immutable audit writer
│   │   │   └── memory_svc.py  # memory + RAG search w/ ACL
│   │   ├── ai/
│   │   │   ├── providers/     # base.py, ollama.py, openai_compat.py,
│   │   │   │                  #   anthropic.py, mock.py  ← swap without rebuild
│   │   │   ├── registry.py    # provider selection + runtime switch
│   │   │   ├── tools/         # tool registry, read-only tools first
│   │   │   ├── graph.py       # agent state graph (LangGraph if installed,
│   │   │   │                  #   else internal equivalent engine)
│   │   │   ├── orchestrator.py# CEO→subagents decomposition & dispatch
│   │   │   └── guards.py      # loop guard, retry cap, budget, timeout
│   │   └── workers/
│   │       └── celery_app.py  # prod task worker (docker only)
│   └── tests/                 # pytest: auth, rbac, tasks, approvals,
│                              #   audit immutability, agent orchestration
└── frontend/
    ├── package.json · tailwind · tsconfig
    ├── public/models/         # GLB assets (swappable)
    └── src/
        ├── app/               # App Router pages:
        │   ├── (auth)/login
        │   └── (console)/
        │       ├── overview  departments  employees  projects
        │       ├── tasks     conversations  meetings  reports
        │       ├── approvals settings     audit-logs
        │       └── world     ← full-screen 3D building
        ├── components/        # UI kit: Table, Card, Badge, Modal, Theme…
        ├── stores/            # zustand: auth, theme, world, tasks
        ├── lib/api.ts         # typed fetch client
        └── three/             # Building, Floor, Character(GLB→fallback),
                               #   Controls(WASD), Labels, EmployeeMarker
```

## 2.1 Key runtime flows

### Task execution (safe by construction)
1. Owner issues instruction → **CEO agent** decomposes into subtasks (bounded depth=2, max 8 subtasks).
2. Subtasks enter the **Task Queue** with `max_retries`, `budget_tokens`, `deadline`, `dependency_ids`.
3. Runner resolves dependencies → dispatches to assigned employee agent with **tool allow-list**.
4. Agent produces a structured result; the runner records `ExecutionLog` (tool name, args, raw result).
   **A task is never marked Completed before the tool/service result is verified.**
5. Sensitive operations route to **Approval workflow** → owner approves/rejects.
6. Result propagates to manager agent → task history + performance metrics updated.
7. **Guards**: max 3 A2A hops per task, max 3 retries, per-task token/time budget,
   cycle detection on correlation_id → forced escalation to owner.

### Security invariants
- All sensitive ops require owner approval (money transfer, external message, ledger posting, record deletion, policy change).
- AuditLog is append-only (DB-level event blocks UPDATE/DELETE; no mutating endpoints).
- RBAC: `owner > manager > employee`; per-employee `allowed_tools` + `permissions`.
- API keys exist only in backend env; passwords stored as PBKDF2-HMAC-SHA256 (salted, iterated).
- External tools start in **Read-Only mode** (`TOOLS_MODE=read_only`).
- Multi-tenant ready: every row carries `company_id` scoping (single company seeded now).

### AI provider abstraction
`AIProvider` interface (`chat(messages, tools, json_mode) -> ProviderResponse`).
Runtime selection: `AI_PROVIDER=mock|ollama|openai|anthropic` — hot-switchable from
Settings (owner only) without rebuilding. Mock provider guarantees offline tests.

## 3. Data model (core tables)

departments, employees, users, projects, tasks, task_dependencies, task_assignees,
task_comments, task_events, conversations, conversation_messages, execution_logs,
agent_messages, approvals, audit_logs, company_memory, agent_memory, project_memory,
decisions, knowledge_documents, meetings, reports, settings, provider_configs.

Task status machine:
`Pending → Assigned → In Progress → Waiting for Approval → Under Review → Completed`
plus `Failed`, `Cancelled`.
