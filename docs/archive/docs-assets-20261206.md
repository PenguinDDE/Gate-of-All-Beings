# 文档资产归档

2026-12-06 把 `docs/` 内的二进制文件移到工作区 `C:\Users\21248\iridescently\archive\20261206-docs-assets\`，包括之前提交 `fc7eaed` 从 Git 删除的 145 个文件。归档沿用原相对路径，`inventory.json` 记录每个文件的原路径、字节数、SHA-256 和来源提交；`SHA256SUMS` 可整体校验。

| 仓库原目录 | 文件数 |
| --- | ---: |
| `docs/design-reference/` | 258 |
| `docs/design-system-v2-audit-assets/` | 3 |
| `docs/homepage-acceptance-assets/` | 2 |
| `docs/ui-history/` | 17 |
| **合计** | **280** |

归档总量 103,495,961 字节。当前检出只保留文字说明和小样张；需要旧图时按 `inventory.json` 的 `original_path` 在归档中打开。移出前已逐文件写入并校验；仓库 Git 历史仍保留删除前的版本。

```powershell
cd C:\Users\21248\iridescently\archive\20261206-docs-assets
Get-FileHash -Algorithm SHA256 -LiteralPath (Get-Content inventory.json | ConvertFrom-Json).files.archived_path
```
