from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

MAX_HISTORY = 6
Question = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
]


class Turn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    question: Question
    answer: str = Field(min_length=1, max_length=8192)


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: Question
    history: list[Turn] = Field(default_factory=list, max_length=MAX_HISTORY)
