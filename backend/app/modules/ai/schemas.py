from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

MAX_HISTORY = 6
MAX_NOTE = 8000
MAX_QUESTION = 2000
Question = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_QUESTION)
]


class Turn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    question: Question
    answer: str = Field(min_length=1, max_length=8192)


class NoteScope(BaseModel):
    model_config = ConfigDict(extra="forbid")
    note_id: UUID
    version: int = Field(ge=1)
    provider: Literal["DeepSeek", "OpenAI"]
    model: str = Field(min_length=1, max_length=200)


class NotePreview(NoteScope):
    title: str
    text: str = Field(min_length=1, max_length=MAX_NOTE)
    truncated: bool


class NoteConsent(NoteScope):
    confirmed: Literal[True]


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: Question
    note_text: str | None = Field(default=None, max_length=MAX_NOTE)
    history: list[Turn] = Field(default_factory=list, max_length=MAX_HISTORY)


class TextPart(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["text"]
    text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=8192)
    ]


class StreamMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    content: list[TextPart] = Field(min_length=1, max_length=1)

    @property
    def text(self) -> str:
        return self.content[0].text


class StreamRequest(BaseModel):
    """仅接收 assistant-ui 的纯文本子集。运行时标识不传给供应商。"""

    model_config = ConfigDict(extra="forbid")
    note: NoteConsent | None = None
    messages: list[StreamMessage] = Field(min_length=1, max_length=2 * MAX_HISTORY + 1)
    tools: (
        Annotated[list[object], Field(max_length=0)]
        | Annotated[dict[str, object], Field(max_length=0)]
    ) = Field(default_factory=list)
    run_config: dict[str, object] = Field(
        default_factory=dict, alias="runConfig", max_length=0
    )
    thread_id: str | None = Field(None, alias="threadId", max_length=128)
    parent_id: str | None = Field(None, alias="parentId", max_length=128)
    assistant_id: str | None = Field(
        None, alias="unstable_assistantMessageId", max_length=128
    )

    @field_validator("messages")
    @classmethod
    def validate_messages(cls, messages: list[StreamMessage]) -> list[StreamMessage]:
        if len(messages) % 2 == 0:
            raise ValueError("Expected a final user message")
        for index, message in enumerate(messages):
            if message.role != ("assistant" if index % 2 else "user"):
                raise ValueError("Expected alternating user and assistant messages")
            if message.role == "user" and len(message.text) > MAX_QUESTION:
                raise ValueError("Question too long")
        return messages

    def to_chat(self, note_text: str | None = None) -> ChatRequest:
        return ChatRequest(
            question=self.messages[-1].text,
            note_text=note_text,
            history=[
                Turn(question=question.text, answer=answer.text)
                for question, answer in zip(
                    self.messages[:-1:2], self.messages[1::2], strict=True
                )
            ],
        )
