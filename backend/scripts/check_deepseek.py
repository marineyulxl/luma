"""保留原单轮检查命令，始终使用 DeepSeek。"""

import sys

from scripts import check_model

QUESTION = check_model.QUESTION


def main() -> int:
    return check_model.main(provider="deepseek")


if __name__ == "__main__":
    sys.exit(main())
