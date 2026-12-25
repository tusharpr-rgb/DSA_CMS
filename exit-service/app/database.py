import os
from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    pass


def _database_url() -> str:
    value = os.environ.get("DATABASE_URL", "")
    if not value:
        raise RuntimeError("DATABASE_URL must be set for the exit service.")
    # The Docker image installs psycopg 3, while local machines may use psycopg2.
    # Pick the driver that is actually installed for postgresql:// URLs.
    if value.startswith("postgresql://") or value.startswith("postgres://"):
        try:
            import psycopg  # noqa: F401
        except ImportError:
            return value
        return "postgresql+psycopg://" + value.split("://", 1)[1]
    return value


engine = create_engine(_database_url(), pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    with SessionLocal() as session:
        yield session


def create_tables() -> None:
    from app import models

    Base.metadata.create_all(bind=engine)
    with engine.begin() as connection:
        dialect = connection.dialect.name
        if dialect == "postgresql":
            connection.execute(
                text("alter table exit_email_deliveries add column if not exists body text not null default ''")
            )
            connection.execute(
                text("alter table exit_email_templates add column if not exists html_body text not null default ''")
            )
        elif dialect == "sqlite":
            columns = [row[1] for row in connection.execute(text("pragma table_info(exit_email_deliveries)")).all()]
            if "body" not in columns:
                connection.execute(text("alter table exit_email_deliveries add column body text not null default ''"))
            template_columns = [row[1] for row in connection.execute(text("pragma table_info(exit_email_templates)")).all()]
            if "html_body" not in template_columns:
                connection.execute(text("alter table exit_email_templates add column html_body text not null default ''"))
