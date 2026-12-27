"""统一文件夹层级与笔记归属。"""

from alembic import op

revision = "b71ef213ae04"
down_revision = "a91f8e32d512"
branch_labels = None
depends_on = None

FIELDS = """id, owner_id, name, name_key, sort_order, created_at, updated_at,
    icon_kind, icon_value, icon_attachment_id, create_request_id, create_request_hash"""


def _directory(table: str, extra: str, order: str) -> None:
    op.execute(f"""
        CREATE TABLE {table} (
            id uuid PRIMARY KEY,
            owner_id uuid NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
            name text NOT NULL, name_key text NOT NULL,
            sort_order integer NOT NULL DEFAULT 0,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            icon_kind text, icon_value text, icon_attachment_id uuid,
            create_request_id uuid, create_request_hash text,
            UNIQUE(owner_id, id),
            CONSTRAINT uq_{table}_create_request UNIQUE(owner_id, create_request_id),
            CONSTRAINT fk_{table}_icon_attachment FOREIGN KEY(owner_id, icon_attachment_id)
                REFERENCES attachments(owner_id, id) ON DELETE RESTRICT,
            CONSTRAINT ck_{table}_create_request CHECK (
                (create_request_id IS NULL) = (create_request_hash IS NULL)),
            CONSTRAINT ck_{table}_icon CHECK (
                (icon_kind IS NULL AND icon_value IS NULL AND icon_attachment_id IS NULL) OR
                (icon_kind IS NOT NULL AND (
                    (icon_kind IN ('emoji','builtin') AND icon_value IS NOT NULL
                        AND length(btrim(icon_value)) > 0 AND icon_attachment_id IS NULL) OR
                    (icon_kind = 'image' AND icon_value IS NULL AND icon_attachment_id IS NOT NULL)))),
            {extra}
        )
    """)
    op.execute(
        f"CREATE INDEX ix_{table}_order ON {table}(owner_id, {order} sort_order, id)"
    )
    op.execute(
        f"CREATE INDEX ix_{table}_icon_attachment ON {table}(owner_id, icon_attachment_id)"
    )
    if table != "spaces":
        scope = "owner_id, space_id" if table == "categories" else "owner_id"
        op.execute(
            f"CREATE UNIQUE INDEX uq_{table}_root ON {table}({scope}, name_key) WHERE parent_id IS NULL"
        )
        op.execute(
            f"CREATE UNIQUE INDEX uq_{table}_child ON {table}({scope}, parent_id, name_key) WHERE parent_id IS NOT NULL"
        )


def _folder_comments() -> None:
    op.execute("COMMENT ON TABLE folders IS '文件夹表'")
    columns = {
        "id": "文件夹ID",
        "owner_id": "所有者ID",
        "parent_id": "上级文件夹ID",
        "name": "名称",
        "name_key": "规范化名称",
        "description": "简介",
        "icon_kind": "图标类型",
        "icon_value": "图标值",
        "icon_attachment_id": "图标附件ID",
        "create_request_id": "新建请求ID",
        "create_request_hash": "新建请求摘要",
        "sort_order": "排序值",
        "created_at": "创建时间",
        "updated_at": "更新时间",
    }
    for column, label in columns.items():
        op.alter_column("folders", column, comment=label)
    op.alter_column("contents", "folder_id", comment="文件夹ID")


def upgrade() -> None:
    _directory(
        "folders",
        """
        description text NOT NULL DEFAULT '',
        parent_id uuid,
        CONSTRAINT not_self CHECK (parent_id IS NULL OR parent_id <> id),
        FOREIGN KEY(owner_id, parent_id) REFERENCES folders(owner_id, id) ON DELETE RESTRICT
    """,
        "parent_id, ",
    )
    op.execute(
        f"INSERT INTO folders ({FIELDS}, description) SELECT {FIELDS}, description FROM spaces"
    )
    op.execute(f"""INSERT INTO folders ({FIELDS}, parent_id)
        SELECT {FIELDS}, coalesce(parent_id, space_id) FROM categories""")
    op.execute("""ALTER TABLE contents ADD COLUMN folder_id uuid,
        ADD CONSTRAINT fk_contents_folder FOREIGN KEY(owner_id, folder_id)
        REFERENCES folders(owner_id, id) ON DELETE RESTRICT""")
    op.execute("UPDATE contents SET folder_id = coalesce(category_id, space_id)")
    op.execute("ALTER TABLE contents DROP COLUMN category_id, DROP COLUMN space_id")
    op.execute("""CREATE INDEX ix_contents_location ON contents
        (owner_id, folder_id, updated_at DESC, id DESC) WHERE deleted_at IS NULL""")
    op.drop_table("categories")
    op.drop_table("spaces")
    _folder_comments()


def downgrade() -> None:
    _directory(
        "spaces", "description text NOT NULL DEFAULT '', UNIQUE(owner_id, name_key)", ""
    )
    _directory(
        "categories",
        """
        space_id uuid NOT NULL, parent_id uuid,
        UNIQUE(owner_id, space_id, id),
        CONSTRAINT not_self CHECK(parent_id IS NULL OR parent_id <> id),
        FOREIGN KEY(owner_id, space_id) REFERENCES spaces(owner_id, id) ON DELETE RESTRICT,
        FOREIGN KEY(owner_id, space_id, parent_id)
            REFERENCES categories(owner_id, space_id, id) ON DELETE RESTRICT
    """,
        "space_id, parent_id, ",
    )
    op.execute(f"""INSERT INTO spaces ({FIELDS}, description)
        SELECT {FIELDS}, description FROM folders WHERE parent_id IS NULL""")
    op.execute(f"""WITH RECURSIVE tree AS (
        SELECT id, id AS root FROM folders WHERE parent_id IS NULL
        UNION ALL SELECT f.id, tree.root FROM folders f JOIN tree ON f.parent_id = tree.id
    ) INSERT INTO categories ({FIELDS}, space_id, parent_id)
        SELECT {FIELDS}, root, nullif(parent_id, root)
        FROM folders JOIN tree USING(id) WHERE parent_id IS NOT NULL""")
    op.execute("""ALTER TABLE contents ADD COLUMN space_id uuid, ADD COLUMN category_id uuid,
        ADD CONSTRAINT category_space CHECK(category_id IS NULL OR space_id IS NOT NULL),
        ADD FOREIGN KEY(owner_id, space_id) REFERENCES spaces(owner_id, id) ON DELETE RESTRICT,
        ADD FOREIGN KEY(owner_id, space_id, category_id)
            REFERENCES categories(owner_id, space_id, id) ON DELETE RESTRICT""")
    op.execute("""UPDATE contents SET space_id = coalesce(c.space_id, f.id), category_id = c.id
        FROM folders f LEFT JOIN categories c USING(id) WHERE contents.folder_id = f.id""")
    op.drop_column("contents", "folder_id")
    op.execute("""CREATE INDEX ix_contents_location ON contents
        (owner_id, space_id, category_id, updated_at DESC, id DESC) WHERE deleted_at IS NULL""")
    op.drop_table("folders")
