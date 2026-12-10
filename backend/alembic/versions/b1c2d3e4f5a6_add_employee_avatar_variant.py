"""add employees.avatar_variant (swappable 3D character)

Revision ID: b1c2d3e4f5a6
Revises: ad07f0b79f51
Create Date: 2026-12-10
"""
from alembic import op
import sqlalchemy as sa

revision = "b1c2d3e4f5a6"
down_revision = "ad07f0b79f51"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("employees",
                  sa.Column("avatar_variant", sa.String(length=40),
                            nullable=False, server_default="soldier"))


def downgrade() -> None:
    op.drop_column("employees", "avatar_variant")
