# CI 回归入口与失败定位

## 两个检查名

- `regression`：分支 push 或手动触发时运行。
- `merge-gate`：Pull Request 事件运行，在 GitHub 生成的合并结果上运行。

两者使用同一个 `.github/workflows/regression.yml`：`regression` job 跑依赖审计、构建与回归，`lab-regression` / `lab-merge-gate` job 并行跑 LAB 的 Godot 客户端与 gateway 测试（不依赖构建产物，所以不在关键路径上）。两个事件差别只有触发事件、合并检出和检查显示名。不要为了定位失败重复运行整套回归，先看失败步骤与 `regression-report` artifact。

## 纯 markdown 改动的快路径

回归套件里没有任何一项读取 `docs/` 的内容（只有一个测试读 `apps/activation-core/README.md`），所以 job 的第一步会用 `tools/checks/change-scope.sh` 判断本次改动是否只碰了 `.md`：是则跳过安装、构建、浏览器测试和回归套件，只保留依赖审计（约 2 秒）。**job 本身照常运行并报绿**，因此 `regression` / `merge-gate` 不会变成 "Expected" 而阻塞合并。

判断规则是 fail-open：拿不到 base（新分支首次 push、force push、`workflow_dispatch`）、base 取不到、diff 为空、或出现任何一个非 `.md` 文件，都跑全量。要强制全量，用 `workflow_dispatch` 手动触发。因为规则是"只要有一个非 md 文件就全量"，`apps/activation-core/README.md` 这种被测试断言的 markdown 仍在全量范围内。

看快路径是否生效：run 里 `Decide whether this change can reach the suite` 步骤会打印改动文件和 `full=true|false`，其后各步骤显示 skipped 即生效。

本地验证判断逻辑（`BASE_SHA` 必须是远端已有的完整 SHA，脚本会先 `git fetch` 它）：

```bash
BASE_SHA=$(git rev-parse origin/master) bash tools/checks/change-scope.sh
```

## 本地入口

```powershell
# 只验证回归摘要记录逻辑
python -X utf8 tools/checks/test_regression.py

# 完整回归；只使用脚本创建的临时 test 存储
python -X utf8 tools/checks/regression.py --full --report $env:TEMP\regression-report.json

# 已有构建候选时，额外检查所有批准根域的门户路由
python -X utf8 tools/checks/regression.py --full `
  --modules <candidate>\modules `
  --report $env:TEMP\regression-report.json

# LAB Godot 客户端测试：apps/huiguan-lab/client/tests/ 下所有 `extends SceneTree` 的脚本
python -X utf8 tools/checks/lab-godot-client.py --godot E:\Iridescently\labs\Godot\Godot_v4.7.2-stable_win64.exe
```

LAB 客户端测试在 CI 中下载固定的 Godot 4.7.2（校验 SHA512），先 headless 导入工程再逐个运行。退出码非 0，或输出 `SCRIPT ERROR` / `Parse Error`，都算失败。新测试只要放进 `client/tests/`、首行写 `extends SceneTree`，就会自动纳入；只被 preload 的辅助脚本不用这样写。

## 失败定位

每个检查项会先打印模块名、完整 argv 和工作目录，失败时打印退出码。JSON 摘要中的失败项还包括 `command`、`command_text`、`cwd`、`exit_code` 和不含凭据的诊断提示；不会记录子进程环境变量或输出内容。

常见路径问题会在回归开始前直接指出：`--modules` 必须存在且为目录。Node/npm 缺失时保留可读的工具名运行，让失败项明确显示缺失的可执行文件，而不是把 `None` 传入子进程。

依赖审计只读 lockfile，排在安装之前，锁文件有高危漏洞时几秒内失败，不会等构建和回归跑完。CI 依赖只在安装步骤执行一次：根 npm workspace、四个模块、activation-core 的 pnpm 依赖、Playwright Chromium 和 ffmpeg；后续 build、domain scan 和 regression 复用同一工作区，不重复安装或无意义重跑。npm、pnpm store、pip、Playwright 与 Godot 二进制都按 lockfile 或版本号缓存，依赖不变时不再下载。
