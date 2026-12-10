# 🏢 VIRTUAL COMPANY — 3D AI Corporate Simulation

نظام شركة افتراضية واقعية داخل مبنى ثلاثي الأبعاد، بموظفين **AI Agents حقيقيين** (15 موظفًا متخصصًا) يعملون تحت إشراف المالك المدير الأعلى.

A production-shaped web system: a navigable 3D office building, 15 specialized AI-agent employees orchestrated by a CEO agent, task/approval/audit governance, and a hot-swappable AI provider layer.

---

## ✨ المميزات / Features

| المجال | ما هو منفّذ |
|---|---|
| 🏗️ **3D World** | مبنى 3 طوابق بزجاج خارجي وغرف أقسام معلَّمة، شخصيات **GLB** (`Soldier.glb` — قابلة للاستبدال) مع بديل إجرائي، تنقّل **WASD + ماوس** (Pointer Lock)، تبديل طوابق، اختيار الموظفين بالنقر، شارات حالة حيّة |
| 🤖 **AI Agents** | 15 موظفًا: تعليمات نظام، مهارات، أدوات مسموحة، صلاحيات، ذاكرة، مقاييس أداء. الموظفون يتواصلون عبر رسائل A2A **بحد أقصى للمحاولات يمنع الحلقات** |
| 🧠 **Orchestration** | تعليمات المالك → **CEO يجزّئها** إلى ≤8 مهام → توزيع حسب التخصص → تنفيذ بأدوات → **بوابة تحقق**: لا مهمة "مكتملة" بدون سجل أداة ناجح موثّق → تقرير |
| 🛡️ **Governance** | موافقات المالك للأعمال الحساسة (مال، حذف، رسالة خارجية، ترحيل)، **Audit Log غير قابل للتعديل** (محظور على مستوى قاعدة البيانات)، RBAC (owner/manager/employee) |
| 🔌 **AI Providers** | `mock` (يعمل دون إنترنت) / `ollama` / `openai` / `anthropic` — تبديل **ساخن** من Settings دون إعادة بناء. المفاتيح في الـ Backend فقط |
| 📊 **Console** | 15 صفحة: Overview, Departments, Employees, Projects, Tasks, AI Conversations, Meetings, Reports, Approvals, Settings, Audit Logs, World… وضع Dark/Light |
| 🧰 **Tasks** | دورة حياة كاملة (8 حالات)، أولويات، مواعيد، تبعيات **مع كشف الدوران**، تعليقات، مرفقات، تاريخ تنفيذ، ميزانية توكنز/محاولات لكل مهمة |
| 📚 **Memory & RAG** | ذاكرة مشتركة للشركة + ذاكرة كل وكيل + ذاكرة مشاريع + قرارات + قاعدة معرفية **مع صلاحيات وصول** (restricted docs لا تتسرب) |
| ⚙️ **Infra** | FastAPI + SQLAlchemy + Alembic (25 جدولًا) · Next.js 15 + Tailwind + R3F/Drei · Docker Compose (PostgreSQL, Redis, Celery, Ollama, n8n اختيارية) |

---

## 🚀 التشغيل / Quick Start

### الطريقة A — Docker (موصى بها، تشبه الإنتاج)

```bash
cp .env.example .env        # عدّل SECRET_KEY
docker compose up --build
# Frontend: http://localhost:3000   ·   API: http://localhost:8000/api/docs
```

### الطريقة B — بدون Docker (تطوير محلي)

**Backend:**
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m seed                # تهيئة دنيوية: شركة + حساب المالك فقط (بدون بيانات تجريبية)
uvicorn app.main:app --reload --port 8000
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev                    # http://localhost:3000 (يمرّر /api إلى :8000)
```

> في وضع بدون Docker يعمل النظام بـ **SQLite + طابور داخلي + mock provider** تلقائيًا — لا يحتاج Redis/PostgreSQL/إنترنت.

---

## 🌐 Live Deployments (Vercel + Supabase)

| Service | URL | Notes |
|---|---|---|
| **Frontend (console)** | https://virtual-company-snowy.vercel.app | Next.js on Vercel — rewrites `/api/*` to the backend (server-side) |
| **Backend API (FastAPI)** | https://virtual-company-api.vercel.app | Vercel Python runtime (zero-config ASGI, `backend/app/main.py`) |
| **Database (PostgreSQL 17)** | Supabase project `virtual-company-db` | Shared IPv4 pooler — transaction mode, port 6543, prepared statements off |
| **Source** | https://github.com/ehabalyazid-max/virtual-company | `main` branch |

Backend env vars on Vercel: `DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS`, `ENVIRONMENT=production`, `DEBUG=false`; frontend env: `API_PROXY_TARGET`. Local development still runs on SQLite + `http://127.0.0.1:8000` with zero setup.

## 🔑 حساب الدخول (بدون بيانات تجريبية)

| الدور | اسم المستخدم / الإيميل | كلمة المرور |
|---|---|---|
| **Owner** (المدير الأعلى) | `ehabmgalyazid` (أو `ehab.galal@smell-smile.com`) | `01033933754` |
| **كلمة مرور الإعدادات** (تفتح صفحة الإعدادات) | — | `01033933754` |

> 🧹 **لا توجد أي بيانات Seed تجريبية** — الشركة تبدأ بقسم المالك فقط؛ تُنشئ الأقسام والموظفين
> والمهام من الواجهة، وتحذفها وتمنح الصلاحيات كما تشاء (توظيف/فصل/صلاحيات من صفحة الموظفين).
> 🖥 **متصفح الوكيل**: من صفحة المحادثات اطلب فتح أي رابط (مثال: `https://smell.systemerp.space/`)
> وسترى شاشته الحيّة بزر «شاشة مباشرة».

---|---|---|
| **Owner** (المدير الأعلى) | `ehab.galal@smell-smile.com` | `01033933754` |
| Manager (COO) | `coo@virtualcompany.test` | `Staff!Demo123` |
| Employee (Content Creator) | `creator@virtualcompany.test` | `Staff!Demo123` |

> ⚠️ تُستخدم في التطوير فقط — غيّرها أو احذفها في الإنتاج. كل بيانات Seed تحمل إشارة `SEED` في الواجهة وسجل التدقيق.

---

## 🗂️ هيكل المشروع

```
virtual-company/
├── docker-compose.yml · .env.example · README.md
├── docs/ARCHITECTURE.md · docs/API.md
├── backend/                      # FastAPI
│   ├── app/{main,config,db,security}.py
│   ├── app/models/               # org · work · ai · memory · governance · misc
│   ├── app/api/                  # 14 routers (auth, tasks, approvals, world…)
│   ├── app/services/             # audit · rbac · task_queue · approvals
│   ├── app/ai/
│   │   ├── providers/            # mock · ollama · openai · anthropic (AIProvider)
│   │   ├── registry.py           # hot-switch provider
│   │   ├── tools/registry.py     # 19 tool + RBAC + read-only external gate
│   │   ├── guards.py             # loop / retry / budget / timeout
│   │   ├── graph.py              # LangGraph (fallback: built-in engine)
│   │   └── orchestrator.py       # PLAN→ASSIGN→EXECUTE→REVIEW→REPORT
│   ├── alembic/                  # migration مولَّد تلقائيًا
│   ├── seed.py
│   └── tests/                    # 25 اختبار pytest
└── frontend/                     # Next.js 15 + R3F
    ├── public/models/Soldier.glb # شخصية GLB (استبدلها بأي GLTF)
    └── src/
        ├── app/(console)/        # 15 صفحة
        ├── three/                # building · character · world (WASD/click)
        ├── stores/               # zustand: auth · theme
        └── lib/                  # api client + logic (8 اختبارات vitest)
```

---

## 🧪 الاختبارات / Tests

```bash
cd backend  && python -m pytest tests/ -q     # 25 passed
cd frontend && npx vitest run                 # 8 passed
```

---

## 🔐 الأمان (ملخّص)

- كلمات المرور: **PBKDF2-HMAC-SHA256** (390k iterations + salt) — لا نص صريح أبدًا.
- JWT عبر `SECRET_KEY` من البيئة فقط؛ لا مفاتيح في Frontend ولا في قاعدة البيانات.
- **كل عملية حساسة → موافقة المالك**: تحويل مالي، حذف سجلات، ترحيل قيود، رسائل خارجية، تعديل سياسات.
- الأدوات الخارجية بوضع **read_only**: تُنتج طلب موافقة بدل التنفيذ.
- Audit Log: إضافة فقط — أحداث SQLAlchemy تمنع UPDATE/DELETE، و endpoint الحذف يعيد 405 حتى للمالك.
- تعدد الشركات جاهز (`company_id` في الجداول الرئيسية) لعزل البيانات مستقبلًا.
- HTTPS إلزامي خلف reverse proxy في الإنتاج.

## ⚙️ الإعدادات المهمة

| متغيّر | الافتراضي | ملاحظة |
|---|---|---|
| `AI_PROVIDER` | `mock` | `ollama`/`openai`/`anthropic` — ويُبدَل أيضًا من Settings |
| `TOOLS_MODE` | `read_only` | الأدوات الحساسة تحتاج موافقة |
| `QUEUE_BACKEND` | `inproc` | `celery` في Docker |
| `DATABASE_URL` | sqlite | postgresql في Docker |
| `MAX_A2A_HOPS` | 3 | حارس الحلقات بين الوكلاء |

## 📖 التوثيق
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — المعمارية الكاملة وتدفقات التنفيذ
- [docs/API.md](docs/API.md) — مرجع الـ API
- Swagger: `http://localhost:8000/api/docs`
