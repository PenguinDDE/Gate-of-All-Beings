# 众生之门—西木会馆 · Gate of All Beings

> **源码公开，但不是开源授权。** 本仓库默认不授予复用许可；只有经权利人明确标记的原创代码适用 [PolyForm Noncommercial 1.0.0](LICENSES/PolyForm-Noncommercial-1.0.0.txt)。原创代码、上游代码、素材与共创内容三类权利的完整边界见 [docs/LEGAL.md](docs/LEGAL.md)。

《众生之门—西木会馆》是一个非商业、非官方的《罗小黑战记》同人共创企划：**西木会馆**是网站与共创社区（OC 设表、同人画廊、角色档案），**众生之门**是游戏部分（Godot 联机 LAB + 网页玩法）。

本仓库是**公开主源码仓库，不是生产工作区**：用户数据、未授权素材和部署凭证不进来；合并 PR 不等于部署。

玩家入口：[西木会馆](https://huiguan.iridescently.cn/) · [同人画廊](https://huiguan.iridescently.cn/fan.html) · [LAB 浏览器版](https://pc-lab.iridescently.cn/) · [Windows EXE][lab-windows] · [Android APK][lab-android] · [网页玩法入口](https://zszm.iridescently.cn/)。
客户端安装包在独立[发布仓库][lab-release]；源码合并不代表客户端已发包。

## 你想做什么

第一次进来按 1 → 4 走；其余按需跳转。

| 想做的事 | 入口 |
| --- | --- |
| 1. 装好依赖 | [环境要求](#环境要求) |
| 2. 跑起来 | [三分钟上手](#三分钟上手) → [运行完整站点](#运行完整站点) |
| 3. 找到要改的模块 | [仓库结构](#仓库结构) · [架构](docs/architecture.md) · [仓库布局](docs/repository-layout.md) |
| 4. 提交前自检 | [常用检查](#常用检查) · [贡献要点](#贡献要点) → [贡献指南](CONTRIBUTING.md) |
| 改 Godot 联机客户端 | [apps/huiguan-lab](apps/huiguan-lab/README.md) |
| 改网站或网页玩法 | 在[仓库结构](#仓库结构)找到模块，进该目录看 README |
| 报告问题或提案 | [查已有 issue][issues] → [问题表单][new-issue] · [Discussions][discussions] |
| 读全部文档 | [docs/README.md](docs/README.md) |

## 环境要求

| 依赖 | 版本 | 说明 |
| --- | --- | --- |
| Node.js | 22 | 见 `.nvmrc`；npm lockfile v3 |
| Python | 3.12 | 见 `.python-version`；不要用 3.10／3.11 代替 |
| Git | ≥ 2.30 | — |
| Playwright | 随根依赖 | 只跑浏览器测试时需要 |
| FFmpeg | 在 PATH，或设 `FFMPEG_PATH` | 只在构建首页／Gallery 预览时需要 |

Windows 用 PowerShell；CI 同时跑 Linux，脚本不要写死盘符或反斜杠路径。

## 三分钟上手

```powershell
git clone https://github.com/iridescent1208234593-debug/Gate-of-All-Beings.git
cd Gate-of-All-Beings

npm ci                      # 根依赖
npm ci --prefix apps/cards  # 只装你要跑的模块；apps/slay 未跟踪 lockfile，用 npm install --prefix apps/slay
```

**数据隔离是硬规则：只能用 `development` 或 `test`，存储根必须在检出目录之外。**

```powershell
$env:IRIDESCENTLY_STORAGE_ROOT = Join-Path $env:TEMP 'iridescently-dev'
$env:IRIDESCENTLY_ENVIRONMENT  = 'development'
```

不要设 `production`，不要把真实 `users.db`、上传、备份或 secrets 复制进仓库。`test` 根只放临时目录，用完可删。完整步骤（含各模块安装命令、Gallery 占位素材、停止与失败矩阵）见[本地开发环境与启动矩阵](docs/development/local-onboarding.md)。

单个模块用 Vite／原生 Canvas／Python 服务／Next.js 等不同技术栈，进对应目录按 README 启动，没有一条命令适用于全部模块。

## 运行完整站点

不能直接从源码树启动。必须先构建候选、封存不可变 Release，再由本机 runtime 起服务：

```powershell
npm run build:site
npm run build:release                      # modules + homepage
python tools/runtime/backup-storage.py snapshot
npm run release:seal
python tools/runtime/local-runtime.py start   # 127.0.0.1:8080 统一入口
python tools/checks/local-smoke.py            # 只读冒烟
python tools/runtime/local-runtime.py status  # 或 stop
```

回滚：`npm run release:rollback -- <release-id>`（只移动 channel，不重写 Release）。端口、监听地址与排障见[本机运行与排障](docs/operations.md)；发布与封存规则见[发布流程](docs/release-workflow.md)。

## 仓库结构

每个模块的启动方式看该目录 README；模块构建与挂载方式全表见 [apps/README.md](apps/README.md)。

### 入口、站点与壳

| 路径 | 内容 |
| --- | --- |
| [`apps/www`](apps/www/README.md) | 主站首页与 Gallery；首页构建只在外部 Release 根生成候选 |
| [`apps/huiguan`](apps/huiguan/README.md) | 西木会馆：账号、OC 设表、同人画廊 |
| `apps/oc` | 人设站／馆长设定；无独立 README，由统一入口按 Host 提供 |
| `apps/shell` | 统一壳与导航：`portal.json` 是入口唯一数据源，`/app/shell/m/<名>` 挂载模块 |
| [`services/platform`](services/platform/README.md) | 统一入口、账户、会话、存储契约与平台测试 |

### 游戏与网页玩法

`apps/` 里只有 `huiguan-lab` 是 Godot 联机游戏，其余是网站或网页玩法；网页入口存在不代表模块已上线，线上状态以实际入口和部署记录为准。

| 路径 | 内容 |
| --- | --- |
| [`apps/huiguan-lab`](apps/huiguan-lab/README.md) | Godot 联机 LAB V2：2D／3D 视图、OC、聊天、「虹之间」；独立本机联机世界，不进 Release |
| [`apps/cards`](apps/cards/README.md) | 众生之门主前端：3D 门景开场、门庭、卡牌历练、[六系试炼与共创工作簿](apps/cards/README.md#六系试炼与共创)；入口 zszm.iridescently.cn |
| [`apps/management`](apps/management/README.md) | 灵境会馆经营（Vite + React，embed 挂载） |
| [`apps/ecology`](apps/ecology/README.md) | 生态模拟（Vite，embed 挂载，卸载时停 RAF） |
| [`apps/juling`](apps/juling/README.md) | 聚灵：文字修仙游戏（静态拷贝 + 内联 IIFE，API 上游独立运行） |
| [`apps/aeon`](apps/aeon/README.md) | AEON 文明模拟：每只生物各自的小型神经网络进化 |
| [`apps/slay`](apps/slay/README.md) | Slay the Web 卡牌引擎，挂载进 `#SlayTheWeb` |
| [`apps/softie`](apps/softie/README.md) | 软乎乎：灵体互动（Vite，`mount`／`unmount`） |
| [`apps/world-map`](apps/world-map/README.md) | Three.js 环形世界地图；同域 iframe 隔离 WebGL 与键鼠事件 |

### 独立页面与分发

| 路径 | 内容 |
| --- | --- |
| [`apps/activation-core`](apps/activation-core/README.md) | 独立 Next.js 应用，不由门户启动；README 标注状态为重构中 |
| [`apps/art-orders`](apps/art-orders/README.md) | 众生绘卷美术工单：发单、认领、交稿、验收、贡献分；演示副本用浏览器本地存储 |
| [`apps/bilibili-toy`](apps/bilibili-toy/README.md) | B站 Toy 门庭页：独立分发渠道，不含账号与上传，只读会馆匿名接口 |

### 共享源码与工具

| 路径 | 内容 |
| --- | --- |
| [`packages/`](packages/README.md) | 跨站共享源码：shared-ui／types／data／session、site-domains；共享能力优先落这里 |
| `tools/` | 构建、发布、本机运行、检查与运维脚本，见[仓库布局](docs/repository-layout.md) |
| `infra/` | 入口生成物与探针 |
| `docs/` | 架构、开发、发布、存储与运维文档，索引见 [docs/README.md](docs/README.md) |

## 常用检查

| 命令 | 用途 |
| --- | --- |
| `npm run build:modules` / `build:site` / `build:homepage` | 分别构建模块、站点、首页候选 |
| `python services/platform/tests/verify_portal.py` | 门户路由、Host 与 Origin 策略 |
| `python tools/checks/regression.py --full` | 全量回归，只用临时 `test` 存储；`--report <path>` 另存 JSON |
| `npm run check:world-map` | 世界地图模块单独检查 |
| `python tools/checks/local-smoke.py` | runtime 起来后的只读冒烟 |

八个模块各自的构建、单测、最小交互入口与未验证项基线见[模块测试基线](docs/development/module-test-baseline.md)。**没跑的检查不算通过**；PR 里附实际执行的命令和结果，纯文档改动检查链接、格式与命令是否属实即可。

## 贡献要点

- 从最新 `master` 切分支：`feat/`、`fix/`、`refactor/`、`docs/`、`test/`、`infra/`、`chore/`。一分支一 PR，禁止直推 `master`、禁止强推或改写共享历史，协作者分支评审前不动。
- 提交信息用 Conventional Commits：`feat(cards): 出行归来展示三项变化`。
- AI 协作先读 [AGENTS.md](AGENTS.md)，术语与字段命名见[术语表](docs/development/GLOSSARY.md)与[命名与契约](docs/development/NAMING_AND_CONTRACTS.md)。
- 完整流程、审查标准与行为准则见[贡献指南](CONTRIBUTING.md)。

## 边界

- 生产（香港数据、上传、nginx、systemd、发布）、Cloudflare、DNS、Tunnel、OAuth 登记只在负责人明确授权下变更；本机不承载生产流量。
- 运行时数据、上传、数据库、密钥、原件、证据、协作者的创作不进仓库，也不作为"清理"删除。
- GitHub 默认分支反映源码进度，不代表功能已部署、开放或打包。

## 延伸阅读

完整索引见 [docs/README.md](docs/README.md)。常看的：

| 文档 | 内容 |
| --- | --- |
| [架构](docs/architecture.md) · [仓库布局](docs/repository-layout.md) · [工程工作区](docs/workspace.md) | 系统组成、目录结构、本机工作区与存储根 |
| [数据库](docs/database.md) · [认证](docs/auth.md) · [API 清单](docs/api.md) · [钩子与约定](docs/hooks.md) | 数据、身份、接口与扩展点 |
| [本地开发指引](docs/development/local-onboarding.md) · [发布流程](docs/release-workflow.md) · [分支策略](docs/development/BRANCH_STRATEGY.md) | 开发、构建、封存与分支 |
| [本机运行与排障](docs/operations.md) · [恢复手册](docs/recovery.md) | 端口、启动、备份与恢复 |
| [众生之门流程集成](docs/zszm-flow-integration.md) · [账户与存档边界](docs/zszm-identity-and-save-map.md) | 网页玩法流程与身份／存档边界 |
| [应用模块](apps/README.md) · [共享资源](packages/README.md) | 子项目维护入口 |

## 来源与许可

本仓库包含原创内容和多个上游开源项目：上游代码按各自原许可处理（`apps/slay`、`apps/softie`、`apps/aeon`、`apps/activation-core`、`apps/www/gallery-engine` 各有自己的上游或许可声明），原创代码只有明确标记才适用非商业许可。完整边界以 [docs/LEGAL.md](docs/LEGAL.md) 为准。

公开的是项目源码与开发文档。第三方代码、角色设定、插画、音乐、用户内容及研究资料各有授权边界；公开可见不等于可以任意转载或再分发。站内不收费、不卖作品、不做广告；自愿赞赏仅用于维护，不换取站内权益。

[lab-release]: https://github.com/iridescent1208234593-debug/Gate-of-All-Beings-Public-public/releases/latest
[lab-windows]: https://github.com/iridescent1208234593-debug/Gate-of-All-Beings-Public-public/releases/latest/download/Huiguan-LAB-Windows-x86_64.exe
[lab-android]: https://github.com/iridescent1208234593-debug/Gate-of-All-Beings-Public-public/releases/latest/download/Huiguan-LAB-Android.apk
[discussions]: https://github.com/iridescent1208234593-debug/Gate-of-All-Beings/discussions
[issues]: https://github.com/iridescent1208234593-debug/Gate-of-All-Beings/issues
[new-issue]: https://github.com/iridescent1208234593-debug/Gate-of-All-Beings/issues/new/choose
