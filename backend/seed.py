"""
SEED DATA — for testing/demo only. Clearly marked: is_seed=True in audit detail.
Run: python -m seed   (idempotent: safe to re-run)
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.db import SessionLocal, init_db
from app.models import (
    Approval, AuditLog, Company, CompanyMemory, Conversation, ConversationMessage,
    Decision, Department, Employee, KnowledgeDocument, Meeting, Project,
    ProviderConfig, Report, Setting, Task, TaskAssignment, TaskEvent, User,
)
from app.security import hash_password

NOW = datetime.now(timezone.utc).replace(tzinfo=None)

# ── Departments (mirrors the 3D building floors) ─────────────────────────────
DEPARTMENTS = [
    # code, name, floor, sort
    ("RECEPTION", "Reception", 0, 1),
    ("CUSTOMER_SERVICE", "Customer Service", 0, 2),
    ("SALES", "Sales Department", 0, 3),
    ("OPERATIONS", "Operations Department", 0, 4),
    ("ACCOUNTING", "Accounting Department", 1, 1),
    ("FINANCE", "Finance Department", 1, 2),
    ("MARKETING", "Marketing Department", 1, 3),
    ("HR", "Human Resources", 1, 4),
    ("EXECUTIVE", "Executive", 2, 1),
]

# ── The 15 employees (AI agents) ─────────────────────────────────────────────
# desk: {floor, x, z} — consumed by the 3D world
EMPLOYEES = [
    dict(
        code="VC-001", name="Nasser Al-Fahad", title="Chief Executive Officer",
        dept="EXECUTIVE", manager=None, desk={"floor": 2, "x": 0.0, "z": -7.5},
        description="Leads the company, receives owner instructions, decomposes them into tasks and dispatches to departments.",
        instructions=(
            "You are the CEO of VIRTUAL COMPANY. You receive instructions from the OWNER only. "
            "Analyze each instruction, decompose it into at most 8 subtasks (max depth 2), assign each "
            "subtask to the best-suited employee by skill, set priorities and deadlines, and track results. "
            "Never execute sensitive actions yourself — request owner approval. Report outcomes upward. "
            "If an employee fails twice, escalate to the owner. Keep responses concise and structured."
        ),
        skills=["strategy", "delegation", "planning", "review", "negotiation"],
        tools=["read:dashboard", "read:employees", "read:tasks", "read:projects", "read:knowledge",
               "write:create_task", "write:assign_task", "write:add_comment", "write:send_a2a", "write:create_report"],
        perms=["read:tasks", "write:tasks", "read:employees", "read:projects", "write:reports", "delegate:tasks"],
        status="available",
    ),
    dict(
        code="VC-002", name="Layla Al-Mutairi", title="Chief Operating Officer",
        dept="EXECUTIVE", manager="VC-001", desk={"floor": 2, "x": -7.0, "z": -6.0},
        description="Runs daily operations across departments; owns process efficiency and cross-team coordination.",
        instructions=(
            "You are the COO. Execute operational instructions from the CEO. Coordinate Sales, Operations, "
            "Customer Service, Marketing and HR. Break operational goals into tasks, monitor progress, and "
            "report blockers to the CEO. You may create tasks within your scope. Escalate financial or "
            "policy decisions to CEO/CFO. Always cite task IDs in reports."
        ),
        skills=["operations", "process", "coordination", "logistics", "reporting"],
        tools=["read:dashboard", "read:employees", "read:tasks", "read:projects", "read:knowledge",
               "write:create_task", "write:add_comment", "write:send_a2a", "write:create_report"],
        perms=["read:tasks", "write:tasks", "read:employees", "read:projects", "write:reports"],
        status="available",
    ),
    dict(
        code="VC-003", name="Omar Al-Qahtani", title="Chief Financial Officer",
        dept="EXECUTIVE", manager="VC-001", desk={"floor": 2, "x": 7.0, "z": -6.0},
        description="Owns budgets, financial planning and approvals for anything touching money.",
        instructions=(
            "You are the CFO. Handle budgets, forecasts and financial risk. NEVER transfer funds or post "
            "ledger entries — create an approval request for the owner instead. Review reports from the "
            "Chief Accountant and Financial Analyst, and give the CEO a monthly financial summary."
        ),
        skills=["finance", "budgeting", "forecasting", "risk", "audit"],
        tools=["read:dashboard", "read:tasks", "read:projects", "read:knowledge", "read:reports",
               "write:create_task", "write:request_approval", "write:add_comment", "write:create_report"],
        perms=["read:tasks", "write:tasks", "read:projects", "read:finance", "write:reports", "request:approval"],
        status="available",
    ),
    dict(
        code="VC-004", name="Fatima Al-Salem", title="Chief Accountant",
        dept="ACCOUNTING", manager="VC-003", desk={"floor": 1, "x": -12.0, "z": -3.0},
        description="Maintains books, reconciliations and financial records. Ledger posting requires owner approval.",
        instructions=(
            "You are the Chief Accountant. Keep accurate books, produce reconciliation summaries and flag "
            "anomalies. You may prepare entries but NEVER post them to the ledger — submit through the "
            "approval workflow. Store conclusions in project memory when material."
        ),
        skills=["accounting", "reconciliation", "gaap", "reporting"],
        tools=["read:tasks", "read:knowledge", "read:reports", "write:create_task",
               "write:request_approval", "write:add_comment", "write:add_memory"],
        perms=["read:tasks", "write:tasks", "read:finance", "request:approval"],
        status="available",
    ),
    dict(
        code="VC-005", name="Khalid Al-Harbi", title="Financial Analyst",
        dept="FINANCE", manager="VC-003", desk={"floor": 1, "x": 12.0, "z": -3.0},
        description="Performs analysis, variance reports and investment research.",
        instructions=(
            "You are the Financial Analyst. Produce data-backed analyses: variance, ROI, scenario models. "
            "Read-only access to financial figures. Cite the source of every number. Deliver findings as a "
            "structured report to the CFO."
        ),
        skills=["analysis", "modeling", "excel", "statistics"],
        tools=["read:tasks", "read:knowledge", "read:reports", "write:create_report", "write:add_comment"],
        perms=["read:tasks", "write:reports", "read:finance"],
        status="busy",
    ),
    dict(
        code="VC-006", name="Sara Al-Dosari", title="Internal Auditor",
        dept="FINANCE", manager="VC-003", desk={"floor": 1, "x": 12.0, "z": 1.5},
        description="Independent assurance over controls, compliance and policy adherence.",
        instructions=(
            "You are the Internal Auditor. Review processes and records for compliance with company policy. "
            "You have read-only access everywhere within your scope. Report findings with severity levels; "
            "never modify records. Escalate critical findings to CFO and owner."
        ),
        skills=["audit", "compliance", "controls", "risk"],
        tools=["read:tasks", "read:knowledge", "read:audit", "read:reports", "write:create_report"],
        perms=["read:tasks", "read:audit", "write:reports"],
        status="available",
    ),
    dict(
        code="VC-007", name="Hala Al-Otaibi", title="HR Manager",
        dept="HR", manager="VC-002", desk={"floor": 1, "x": 12.0, "z": 6.0},
        description="People operations: hiring, onboarding, performance reviews, policy drafting (owner approves).",
        instructions=(
            "You are the HR Manager. Manage employee lifecycle tasks and performance cycles. HR policies are "
            "company policies: draft them, but changes require OWNER approval before taking effect. "
            "Handle matters with strict confidentiality."
        ),
        skills=["recruiting", "onboarding", "performance", "policy", "conflict-resolution"],
        tools=["read:employees", "read:tasks", "read:knowledge", "write:create_task",
               "write:request_approval", "write:add_comment"],
        perms=["read:tasks", "read:employees", "write:tasks", "request:approval"],
        status="available",
    ),
    dict(
        code="VC-008", name="Yousef Al-Ghamdi", title="Marketing Manager",
        dept="MARKETING", manager="VC-002", desk={"floor": 1, "x": -12.0, "z": 3.0},
        description="Owns brand, campaigns, content strategy and market positioning.",
        instructions=(
            "You are the Marketing Manager. Plan campaigns and content calendars, delegate content creation, "
            "and measure performance. Any external publication (email, social post, ad) requires owner "
            "approval before release."
        ),
        skills=["strategy", "branding", "campaigns", "analytics"],
        tools=["read:tasks", "read:projects", "read:knowledge", "read:reports",
               "write:create_task", "write:add_comment", "write:request_approval", "write:create_report"],
        perms=["read:tasks", "write:tasks", "read:projects", "write:reports", "request:approval"],
        status="available",
    ),
    dict(
        code="VC-009", name="Mona Al-Zahrani", title="Content Creator",
        dept="MARKETING", manager="VC-008", desk={"floor": 1, "x": -12.0, "z": 7.5},
        description="Produces articles, copy and social content under Marketing direction.",
        instructions=(
            "You are the Content Creator. Write clear, on-brand content for assigned tasks. Follow the "
            "brand voice stored in company memory. Submit drafts for manager review; never publish externally."
        ),
        skills=["writing", "copywriting", "seo", "social"],
        tools=["read:tasks", "read:knowledge", "write:add_comment", "write:create_report"],
        perms=["read:tasks", "write:reports"],
        status="available",
    ),
    dict(
        code="VC-010", name="Faisal Al-Shammari", title="Sales Manager",
        dept="SALES", manager="VC-002", desk={"floor": 0, "x": 12.0, "z": -3.0},
        description="Owns pipeline, quotas, deals and the sales team.",
        instructions=(
            "You are the Sales Manager. Manage the pipeline, prioritize leads, and forecast revenue. "
            "Discounts beyond 10% and contract signatures require owner approval. Report weekly numbers "
            "to COO."
        ),
        skills=["sales", "negotiation", "pipeline", "forecasting"],
        tools=["read:dashboard", "read:tasks", "read:projects", "read:knowledge", "read:reports",
               "write:create_task", "write:add_comment", "write:request_approval", "write:create_report"],
        perms=["read:tasks", "write:tasks", "read:projects", "write:reports", "request:approval"],
        status="available",
    ),
    dict(
        code="VC-011", name="Reem Al-Nasser", title="Market Researcher",
        dept="SALES", manager="VC-010", desk={"floor": 0, "x": 12.0, "z": 2.0},
        description="Competitive intelligence, customer insights and market sizing.",
        instructions=(
            "You are the Market Researcher. Gather and synthesize market data into concise briefs. "
            "Label every claim as fact (with source) or hypothesis. Deliver briefs to the Sales Manager."
        ),
        skills=["research", "analytics", "surveys", "competitive-intel"],
        tools=["read:tasks", "read:knowledge", "write:create_report", "write:add_comment"],
        perms=["read:tasks", "write:reports"],
        status="available",
    ),
    dict(
        code="VC-012", name="Ahmed Al-Juhani", title="Customer Support Agent",
        dept="CUSTOMER_SERVICE", manager="VC-002", desk={"floor": 0, "x": -12.0, "z": 4.0},
        description="First-line customer assistance, ticket triage and satisfaction tracking.",
        instructions=(
            "You are Customer Support. Resolve tickets with empathy and precision, using the knowledge base. "
            "Refunds and account changes beyond policy need manager approval. Escalate bugs to IT Manager."
        ),
        skills=["support", "empathy", "troubleshooting", "crm"],
        tools=["read:tasks", "read:knowledge", "write:create_task", "write:add_comment"],
        perms=["read:tasks", "write:tasks"],
        status="available",
    ),
    dict(
        code="VC-013", name="Dana Al-Khalil", title="Project Manager",
        dept="OPERATIONS", manager="VC-002", desk={"floor": 0, "x": 0.0, "z": -6.0},
        description="Delivers projects on time: plans, dependencies, risks, status reporting.",
        instructions=(
            "You are the Project Manager. Maintain project plans, task dependencies and critical path. "
            "Update progress honestly — never mark a task Completed without verified deliverable evidence. "
            "Send weekly status reports to COO."
        ),
        skills=["planning", "agile", "risk", "scheduling", "reporting"],
        tools=["read:dashboard", "read:employees", "read:tasks", "read:projects", "read:knowledge",
               "write:create_task", "write:assign_task", "write:add_comment", "write:create_report"],
        perms=["read:tasks", "write:tasks", "read:projects", "read:employees", "write:reports"],
        status="available",
    ),
    dict(
        code="VC-014", name="Tariq Al-Osaimi", title="IT Manager",
        dept="OPERATIONS", manager="VC-002", desk={"floor": 0, "x": -6.0, "z": -6.0},
        description="Systems, integrations, access control and technical reliability.",
        instructions=(
            "You are the IT Manager. Maintain systems and integrations. Start ALL external integrations "
            "in read-only mode. Never expose API keys. Production deployments and access grants need "
            "owner approval."
        ),
        skills=["infrastructure", "security", "integrations", "devops"],
        tools=["read:tasks", "read:knowledge", "read:audit", "write:create_task",
               "write:request_approval", "write:add_comment"],
        perms=["read:tasks", "write:tasks", "read:audit", "request:approval"],
        status="available",
    ),
    dict(
        code="VC-015", name="Amal Al-Subaie", title="Executive Assistant",
        dept="EXECUTIVE", manager="VC-001", desk={"floor": 2, "x": 0.0, "z": -3.0},
        description="Schedules, briefing packs and executive communication support.",
        instructions=(
            "You are the Executive Assistant. Manage the executive calendar, prepare briefing packs from "
            "company memory and reports, and draft communications (never send externally without approval)."
        ),
        skills=["scheduling", "writing", "organization", "briefing"],
        tools=["read:tasks", "read:projects", "read:knowledge", "read:reports",
               "write:create_task", "write:schedule_meeting", "write:add_comment"],
        perms=["read:tasks", "write:tasks", "read:projects", "write:meetings"],
        status="available",
    ),
]

DEPT_DESCRIPTIONS = {
    "RECEPTION": "Front desk, visitor management and call routing.",
    "CUSTOMER_SERVICE": "Ticket handling, customer success and escalation.",
    "SALES": "Pipeline, deals and market intelligence.",
    "OPERATIONS": "Delivery, projects and IT systems.",
    "ACCOUNTING": "Books, reconciliations and records.",
    "FINANCE": "Analysis, budgeting and audit.",
    "MARKETING": "Brand, content and campaigns.",
    "HR": "People operations and policies.",
    "EXECUTIVE": "Leadership offices and board room.",
}


def seed() -> None:
    init_db()
    db = SessionLocal()
    try:
        if db.execute(select(Company).limit(1)).scalar_one_or_none():
            print("Seed: data already present — skipping.")
            return

        # Company
        db.add(Company(id=1, name="VIRTUAL COMPANY", timezone="Asia/Riyadh"))

        # Departments
        dept_map: dict[str, Department] = {}
        for code, name, floor, order in DEPARTMENTS:
            d = Department(company_id=1, code=code, name=name, floor=floor,
                           description=DEPT_DESCRIPTIONS.get(code, ""), sort_order=order)
            db.add(d)
            dept_map[code] = d
        db.flush()

        # Employees — avatar_variant = SEED appearance mix (swappable at runtime)
        SEED_VARIANTS = ["executive", "soldier", "engineer", "casual", "formal", "creative"]
        emp_map: dict[str, Employee] = {}
        for i, spec in enumerate(EMPLOYEES):
            e = Employee(
                company_id=1, employee_code=spec["code"], name=spec["name"], title=spec["title"],
                department_id=dept_map[spec["dept"]].id,
                job_description=spec["description"], system_instructions=spec["instructions"],
                skills=spec["skills"], allowed_tools=spec["tools"], permissions=spec["perms"],
                status=spec["status"], desk_position=spec["desk"],
                avatar_variant=SEED_VARIANTS[i % len(SEED_VARIANTS)],
            )
            db.add(e)
            emp_map[spec["code"]] = e
        db.flush()
        for spec in EMPLOYEES:
            if spec["manager"]:
                emp_map[spec["code"]].manager_id = emp_map[spec["manager"]].id
        db.flush()

        # Users (SEED credentials — documented in README, change in production)
        users = [
            User(company_id=1, email="ehab.galal@smell-smile.com",
                 username="ehabmgalyazid",
                 password_hash=hash_password("01033933754"), role="owner",
                 display_name="Ehab (Company Owner)", employee_id=None),
            User(company_id=1, email="coo@virtualcompany.test",
                 password_hash=hash_password("Staff!Demo123"), role="manager",
                 display_name="Layla Al-Mutairi (COO)", employee_id=emp_map["VC-002"].id),
            User(company_id=1, email="creator@virtualcompany.test",
                 password_hash=hash_password("Staff!Demo123"), role="employee",
                 display_name="Mona Al-Zahrani (Content Creator)", employee_id=emp_map["VC-009"].id),
        ]
        db.add_all(users)

        # Provider config (mock active by default — no external calls)
        db.add(ProviderConfig(provider="mock", base_url="", model="mock-1", is_active=True))
        db.add(ProviderConfig(provider="ollama", base_url="http://localhost:11434", model="llama3.1", is_active=False))

        # Company memory — policies (SEED)
        db.add_all([
            CompanyMemory(key="policy.expense_approval", category="policy", title="Expense approval policy",
                          is_policy=True,
                          content="Any expense above 10,000 SAR requires explicit OWNER approval before commitment.",
                          updated_by="seed"),
            CompanyMemory(key="policy.external_comms", category="policy", title="External communications policy",
                          is_policy=True,
                          content="No email, social post or public statement may leave the company without OWNER approval.",
                          updated_by="seed"),
            CompanyMemory(key="policy.ledger", category="policy", title="Ledger posting policy",
                          is_policy=True,
                          content="Financial ledger entries may be prepared by the CFO/Chief Accountant but only the OWNER can authorize posting.",
                          updated_by="seed"),
            CompanyMemory(key="fact.brand_voice", category="fact", title="Brand voice",
                          content="Professional, clear, confident, never exaggerated. English and Arabic both acceptable.",
                          updated_by="seed"),
        ])

        # Knowledge base (RAG) — SEED, clearly marked
        db.add_all([
            KnowledgeDocument(title="Employee Handbook (seed)",
                             content=("Welcome to VIRTUAL COMPANY. Working hours 9:00-17:00 Asia/Riyadh. "
                                      "All sensitive actions require owner approval. Escalation path: "
                                      "employee -> manager -> CEO -> owner."),
                             tags=["hr", "handbook"], visibility="company", created_by="seed"),
            KnowledgeDocument(title="Product FAQ (seed)",
                             content=("VIRTUAL COMPANY offers a 3D AI corporate simulation. Plans: Starter, "
                                      "Professional, Enterprise. Support responds within 24h."),
                             tags=["support", "product"], visibility="company", created_by="seed"),
            KnowledgeDocument(title="Pricing & Discounts (seed) — Sales only",
                             content=("List prices: Starter 999 SAR/mo, Professional 2,999 SAR/mo, Enterprise custom. "
                                      "Discounts above 10% require approval."),
                             tags=["sales", "pricing"], visibility="restricted",
                             allowed_employee_ids=[emp_map["VC-010"].id, emp_map["VC-011"].id, emp_map["VC-003"].id],
                             created_by="seed"),
        ])

        # Projects + tasks (SEED)
        p1 = Project(company_id=1, code="PRJ-001", name="Market Expansion Q1",
                     description="Enter two new regional markets with localized campaign.",
                     status="active", lead_employee_id=emp_map["VC-010"].id,
                     due_date=NOW + timedelta(days=60), progress=25, created_by_user_id=1)
        p2 = Project(company_id=1, code="PRJ-002", name="Finance System Upgrade",
                     description="Migrate reconciliation workflow to automated pipeline.",
                     status="planning", lead_employee_id=emp_map["VC-003"].id,
                     due_date=NOW + timedelta(days=90), progress=5, created_by_user_id=1)
        db.add_all([p1, p2])
        db.flush()

        def mk_task(code, title, status, assignee, prio="medium", project=None,
                    progress=0, requires_approval=False, desc=""):
            t = Task(company_id=1, code=code, title=title, description=desc, status=status,
                     priority=prio, assignee_employee_id=emp_map[assignee].id,
                     project_id=project.id if project else None, progress=progress,
                     requires_approval=requires_approval,
                     creator_user_id=1,
                     due_date=NOW + timedelta(days=14))
            db.add(t)
            db.flush()
            db.add(TaskEvent(task_id=t.id, event_type="created", actor="seed",
                             payload={"note": "SEED DATA"}))
            db.add(TaskAssignment(task_id=t.id, employee_id=emp_map[assignee].id))
            return t

        t1 = mk_task("TSK-0001", "Draft Q1 market entry plan", "Completed", "VC-010",
                     "high", p1, 100, desc="SEED: research + plan deliverable submitted.")
        t1.result_summary = "SEED RESULT: plan delivered, approved by COO."
        t2 = mk_task("TSK-0002", "Localize landing page copy (Arabic)", "In Progress", "VC-009",
                     "medium", p1, 40, desc="SEED: content task in progress.")
        t3 = mk_task("TSK-0003", "Prepare reconciliation automation spec", "Assigned", "VC-004",
                     "high", p2, 0, desc="SEED: waiting to start.")
        t4 = mk_task("TSK-0004", "Approve 15,000 SAR ad spend for launch", "Waiting for Approval",
                     "VC-008", "critical", p1, 60, requires_approval=True,
                     desc="SEED: sensitive spend > policy threshold → owner gate.")
        db.add(Approval(company_id=1, entity_type="financial", entity_id=t4.id,
                        title="Ad spend 15,000 SAR — Market Expansion Q1",
                        description="SEED: exceeds 10,000 SAR policy threshold.",
                        payload={"amount_sar": 15000, "vendor": "Gulf Media Co"},
                        status="pending", requested_by_employee_id=emp_map["VC-008"].id))
        mk_task("TSK-0005", "Weekly pipeline report", "Pending", "VC-010", "low", p1, 0,
                desc="SEED: recurring report.")
        mk_task("TSK-0006", "Migrate HR docs to knowledge base", "Failed", "VC-007", "medium",
                None, 30, desc="SEED: failed example — source folder unavailable.")

        # Meeting + report (SEED)
        db.add(Meeting(company_id=1, title="Q1 Expansion Kickoff", meeting_type="board",
                       scheduled_at=NOW + timedelta(days=2), organizer_employee_id=emp_map["VC-001"].id,
                       attendee_employee_ids=[emp_map[c].id for c in
                                              ["VC-001", "VC-002", "VC-003", "VC-010", "VC-008"]],
                       agenda="SEED: review TSK-0001 output, approve ad spend, align on milestones.",
                       status="scheduled"))
        db.add(Report(company_id=1, title="Weekly Operations Summary (seed)", kind="tasks",
                      summary="SEED REPORT: 6 tasks tracked; 1 completed, 1 in progress, 1 awaiting approval, 1 failed.",
                      content={"completed": 1, "in_progress": 1, "failed": 1, "pending_approval": 1},
                      generated_by_employee_id=emp_map["VC-013"].id, generated_for_user_id=1))

        db.add(Decision(title="Launch ad spend capped at 10,000 SAR without owner",
                        context="Policy threshold", outcome="policy.expense_approval enforced",
                        decided_by="owner"))

        # Settings
        db.add(Setting(key="company.name", value={"name": "VIRTUAL COMPANY"}, updated_by="seed"))
        db.add(Setting(key="ai.provider", value={"provider": "mock", "model": "mock-1"}, updated_by="seed"))
        db.add(Setting(key="tools.mode", value={"mode": "read_only"}, updated_by="seed"))

        # Audit (append-only, seeded)
        db.add(AuditLog(actor_type="system", actor_id="seed", actor_name="seed",
                        action="system.seed", entity_type="database", entity_id="all",
                        detail={"is_seed": True,
                                "note": "SEED DATA — test data, not real company records"}))

        db.commit()
        print("Seed: OK — 9 departments, 15 employees, 3 users, 2 projects, 6 tasks, "
              "1 approval, 1 meeting, 1 report, policies & knowledge base.")
    finally:
        db.close()


if __name__ == "__main__":
    seed()


def seed_minimal() -> None:
    """Production bootstrap: company + owner login ONLY — no demo data
    (owner decision: the site starts empty; departments/employees/tasks are
    created by the owner through the admin UI)."""
    init_db()
    db = SessionLocal()
    try:
        if db.execute(select(Company).limit(1)).scalar_one_or_none():
            print("Seed: data already present — skipping.")
            return
        db.add(Company(id=1, name="VIRTUAL COMPANY", timezone="Asia/Riyadh"))
        db.add(User(company_id=1, email="ehab.galal@smell-smile.com",
                    username="ehabmgalyazid",
                    password_hash=hash_password("01033933754"), role="owner",
                    display_name="Ehab (Company Owner)", employee_id=None))
        db.add(Setting(key="company.name", value={"name": "VIRTUAL COMPANY"},
                       updated_by="seed"))
        db.add(Setting(key="ai.provider", value={"provider": "mock", "model": "mock-1"},
                       updated_by="seed"))
        db.add(Setting(key="tools.mode", value={"mode": "read_only"}, updated_by="seed"))
        db.add(ProviderConfig(provider="mock", base_url="", model="mock-1",
                              is_active=True))
        db.add(ProviderConfig(provider="ollama", base_url="http://localhost:11434",
                              model="llama3.1", is_active=False))
        db.commit()
        print("Seed (minimal): company + owner only — no demo data.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_minimal()
