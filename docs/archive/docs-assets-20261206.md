# 文档资产归档

2026-12-06 将以下目录中超过 200 KiB 的参考图和截图移至工作区 `archive/20261206-docs-assets/`。归档的 `docs/` 子树沿用原相对路径，`inventory.json` 记录每个文件的原路径、字节数和 SHA-256。145 个文件均在移出检出目录前校验。

| 仓库原目录 | 文件数 |
| --- | ---: |
| `docs/design-reference/` | 140 |
| `docs/design-system-v2-audit-assets/` | 1 |
| `docs/homepage-acceptance-assets/` | 2 |
| `docs/ui-history/` | 2 |

归档总量为 87,892,036 字节。需要引用旧截图时，按清单原路径在工作区归档中查找。此变更仅缩小当前检出的文档目录，既有 Git 历史仍保留。
