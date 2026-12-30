import json
from dataclasses import dataclass

from openai.types.chat import ChatCompletionFunctionToolParam
from pydantic import BaseModel, ConfigDict, Field, ValidationError

SAMPLE_NOTES = (
    "星桥读书会周六下午三点在青竹书屋集合，入场暗号是松果七号。",
    "海风骑行队周日上午八点在灯塔广场出发，记得带水。",
)


class SearchArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    query: str = Field(
        min_length=1, max_length=64, description="单个简短关键词，如活动名"
    )


SEARCH_TOOL: ChatCompletionFunctionToolParam = {
    "type": "function",
    "function": {
        "name": "search_notes",
        "description": "按关键词原文匹配内置的公开样例笔记，无法访问用户资料。",
        "parameters": SearchArgs.model_json_schema(),
    },
}


NOTE_TOOL: ChatCompletionFunctionToolParam = {
    "type": "function",
    "function": {
        **SEARCH_TOOL["function"],
        "description": "只在本轮提供的笔记正文中按关键词匹配，返回命中的行。",
    },
}


@dataclass
class ToolResult:
    status: str
    content: str


def search_notes(query: str) -> list[str]:
    return [note for note in SAMPLE_NOTES if query.casefold() in note.casefold()]


def run_tool(name: str, arguments: str, note_text: str | None = None) -> ToolResult:
    if name != "search_notes":
        return ToolResult("error", "该工具未获允许。")
    try:
        args = SearchArgs.model_validate_json(arguments)
    except ValidationError:
        return ToolResult("error", "请输入一个 1 至 64 字符的 query，不接受其他字段。")
    try:
        if note_text is None:
            notes = search_notes(args.query)
        else:
            term = args.query.casefold()
            notes = [line for line in note_text.splitlines() if term in line.casefold()]
    except Exception:
        return ToolResult("error", "搜索失败。")
    return ToolResult(
        "hit" if notes else "empty", json.dumps(notes, ensure_ascii=False)
    )
