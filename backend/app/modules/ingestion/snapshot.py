"""Validate the inert HTML subset sent by Studio and the extension."""

import re
from html import escape
from html.parser import HTMLParser

TAGS = set(
    "article section main div span p h1 h2 h3 h4 h5 h6 strong b em i u s del sub sup mark small pre code kbd blockquote ul ol li dl dt dd table caption thead tbody tfoot tr th td br hr figure figcaption".split()
)
PROPERTIES = set(
    "color background-color font-weight font-size font-style line-height text-align text-decoration-line white-space display flex-direction flex-wrap flex-grow flex-basis align-items justify-content gap padding margin border border-radius width max-width height min-height grid-template-columns list-style-type vertical-align".split()
)
VALUE = re.compile(
    r"(?:[a-zA-Z0-9#.,% +/\-]|(?:rgb|rgba|hsl|hsla)\([0-9.,% /]+\)){1,150}"
)


class Snapshot(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.output: list[str] = []
        self.stack: list[str] = []
        self.nodes = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.nodes += 1
        if tag not in TAGS or len(self.stack) >= 60 or self.nodes > 15000:
            raise ValueError("无效的原文结构")
        styles = []
        for name, value in attrs:
            if name != "style" or not value:
                raise ValueError("原文含不支持的属性")
            for rule in value.split(";"):
                if not rule.strip():
                    continue
                prop, _, val = rule.partition(":")
                prop, val = prop.strip(), val.strip()
                if prop not in PROPERTIES or not VALUE.fullmatch(val):
                    raise ValueError("原文含不支持的样式")
                styles.append(f"{prop}:{val}")
        attr = ' style="' + ";".join(styles) + '"' if styles else ""
        self.output.append(f"<{tag}{attr}>")
        if tag not in {"br", "hr"}:
            self.stack.append(tag)

    def handle_endtag(self, tag: str) -> None:
        if not self.stack or self.stack.pop() != tag:
            raise ValueError("原文标签未配对")
        self.output.append(f"</{tag}>")

    def handle_data(self, data: str) -> None:
        self.output.append(escape(data, quote=False))


def clean_html(value: str) -> str:
    if not value or "\0" in value or len(value.encode()) > 2_000_000:
        raise ValueError("原文为空或过大")
    parser = Snapshot()
    try:
        parser.feed(value)
        parser.close()
    except AssertionError as exc:
        raise ValueError("无效的原文") from exc
    if parser.stack or not parser.output:
        raise ValueError("原文结构不完整")
    return "".join(parser.output)
