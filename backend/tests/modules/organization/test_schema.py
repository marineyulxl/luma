from datetime import UTC, datetime
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.modules.organization.schemas import CategoryPatch, SpaceCreate, SpacePatch


def test_directory_icon_can_be_set_cleared_or_omitted():
    stamp = datetime.now(UTC)
    request = SpaceCreate.model_validate(
        {
            "request_id": uuid4(),
            "name": "技术",
            "icon": {"kind": "emoji", "value": "💻"},
        }
    )
    assert request.icon is not None
    assert request.icon.kind == "emoji"
    assert (
        "icon"
        not in SpacePatch(expected_updated_at=stamp, name="工作").model_fields_set
    )
    assert (
        SpacePatch(expected_updated_at=stamp, icon=None).model_dump(exclude_unset=True)[
            "icon"
        ]
        is None
    )


@pytest.mark.parametrize(
    "icon",
    [
        {"kind": "emoji", "value": " "},
        {"kind": "builtin", "value": ""},
        {"kind": "image", "value": "image.png"},
        {"kind": "image", "attachment_id": str(uuid4()), "value": "folder"},
        {"kind": "unknown", "value": "folder"},
    ],
)
def test_invalid_icon_combinations_rejected(icon):
    with pytest.raises(ValidationError):
        SpaceCreate.model_validate(
            {"request_id": uuid4(), "name": "技术", "icon": icon}
        )


def test_category_move_requires_complete_target_order():
    stamp = datetime.now(UTC)
    sibling = uuid4()
    patch = CategoryPatch(
        expected_updated_at=stamp, parent_id=None, expected_target_order=[sibling]
    )
    assert "sort_order" not in patch.model_fields_set
    for fields in (
        {"parent_id": None},
        {"sort_order": 0},
        {"expected_target_order": []},
        {"sort_order": -1, "expected_target_order": []},
        {"sort_order": 2, "expected_target_order": [sibling]},
        {"sort_order": 0, "expected_target_order": [sibling, sibling]},
    ):
        with pytest.raises(ValidationError):
            CategoryPatch.model_validate({"expected_updated_at": stamp, **fields})
