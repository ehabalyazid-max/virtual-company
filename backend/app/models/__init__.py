"""Aggregate all models for metadata registration."""
from app.models.org import Company, Department, Employee, User  # noqa: F401
from app.models.work import (  # noqa: F401
    Project, Task, TaskAssignment, TaskComment, TaskDependency, TaskEvent,
)
from app.models.ai import (  # noqa: F401
    AgentMessage, Conversation, ConversationMessage, ExecutionLog, ProviderConfig,
)
from app.models.memory import (  # noqa: F401
    AgentMemory, CompanyMemory, Decision, KnowledgeDocument, ProjectMemory,
)
from app.models.governance import Approval, AuditLog  # noqa: F401
from app.models.misc import Meeting, Report, Setting  # noqa: F401
