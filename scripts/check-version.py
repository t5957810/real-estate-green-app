#!/usr/bin/env python3
"""版號一致性檢查：掃所有版號出現處，不一致 exit 非零。

改版必跑、推版前必過（見 AGENTS.md 版號同步清單）。
skills 自己的版號與程式註解的歷史版號不在檢查範圍。
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# (檔案, 正則)；正則第一個群組為版號（不含 v 前綴）
CHECKS = [
    ("package.json", r'"version"\s*:\s*"([0-9]+\.[0-9]+\.[0-9]+)"'),
    ("version.json", r'"version"\s*:\s*"([0-9]+\.[0-9]+\.[0-9]+)"'),
    ("client/src/version.ts", r'const VERSION\s*=\s*"v([0-9]+\.[0-9]+\.[0-9]+)"'),
    ("server/src/actions.ts", r'APP_CURRENT_VERSION\s*=\s*"([0-9]+\.[0-9]+\.[0-9]+)"'),
    ("README.md", r'v([0-9]+\.[0-9]+\.[0-9]+)'),
    ("INSTALL.md", r'v([0-9]+\.[0-9]+\.[0-9]+)'),
    ("AGENTS.md", r'房地產 App v([0-9]+\.[0-9]+\.[0-9]+)'),
]


def main() -> int:
    found = []  # (檔案, 行號, 版號)
    for rel, pattern in CHECKS:
        path = ROOT / rel
        if not path.exists():
            print(f"✗ 缺檔案：{rel}")
            return 1
        hits = 0
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            for m in re.finditer(pattern, line):
                found.append((rel, lineno, m.group(1)))
                hits += 1
        if hits == 0:
            print(f"✗ {rel} 找不到版號（格式可能被改掉）")
            return 1

    versions = {v for _, _, v in found}
    for rel, lineno, v in found:
        print(f"  {rel}:{lineno}  {v}")
    if len(versions) != 1:
        print(f"✗ 版號不一致：{sorted(versions)}，請照 AGENTS.md 版號同步清單逐處改齊")
        return 1
    print(f"✓ 版號一致：v{versions.pop()}（共 {len(found)} 處）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
