# 文档索引

众生之门的工程与创作文档。项目总览见[仓库首页](../README.md)。

发布从[发布流程](release-workflow.md)进入，安全规则从[安全索引](security/README.md)进入。

## 现行规则与数据契约

- [repository-layout.md](repository-layout.md)：仓库布局、2026-10-26 重构的旧→新路径对照、外部运维入口的新旧路径
- [workspace.md](workspace.md)：本机工程工作区：目录角色、`iridescently-workspace.json`、存储根与运维根的解析、runtime 搬迁
- [architecture.md](architecture.md)：整体架构：统一入口、壳 SPA、模块 embed 协议、构建管线
- [architecture/ENVIRONMENT_BOUNDARIES](architecture/ENVIRONMENT_BOUNDARIES.md)
- [LEGAL.md](LEGAL.md)：许可与权利边界：原创代码的标记与登记、上游许可、素材与共创内容的授权范围
- [auth.md](auth.md)：用户系统：hx_sso 跨站 SSO、会馆账号、OAuth、账号找回
- [api.md](api.md)：API 清单：会馆、卡牌、聚灵、软乎乎、统一入口代理
- [database.md](database.md)：所有数据存储：世界观库、用户库、IndexedDB、SQLite、统一存档
- [hooks.md](hooks.md)：钩子与约定：embed、dispose、portal.json、构建、扩展点
- [networking.md](networking.md)：联机：现状与预留接口设计
- [game-save-ownership](game-save-ownership.md)
- [account-progress-and-leaderboards](account-progress-and-leaderboards.md)
- [storage-runtime-writers](storage-runtime-writers.md)
- [assets](assets.md)
- [asset-registry](asset-registry.md)

### 安全规则

- [security/access-control-matrix](security/access-control-matrix.md)
- [security/attack-surface](security/attack-surface.md)
- [security/content-exposure-map](security/content-exposure-map.md)
- [security/csp-migration-plan](security/csp-migration-plan.md)
- [security/incident-response](security/incident-response.md)
- [security/listener-baseline](security/listener-baseline.md)
- [security/logging-baseline](security/logging-baseline.md)
- [security/scraping-baseline](security/scraping-baseline.md)
- [security/security-baseline](security/security-baseline.md)
- [security/security-question-migration](security/security-question-migration.md)

## 开发、测试与操作手册

### development

- [development/AI_DEVELOPMENT.md](development/AI_DEVELOPMENT.md)：Claude / Codex / Copilot 等 AI 的统一开发规则与交付要求
- [development/AI_TASK_TEMPLATE.md](development/AI_TASK_TEMPLATE.md)：所有开发者共用的单次 AI 任务模板，避免每个人维护一套项目 Prompt
- [development/ARCHIVE_POLICY](development/ARCHIVE_POLICY.md)
- [development/BRANCH_STRATEGY.md](development/BRANCH_STRATEGY.md)：分支策略：trunk、短期分支、线上热修复移植、归档 tag 与删除规则
- [development/CI_REGRESSION](development/CI_REGRESSION.md)
- [development/FAN_GALLERY_HISTORY](development/FAN_GALLERY_HISTORY.md)
- [development/FAN_MODERATION_RFC](development/FAN_MODERATION_RFC.md)
- [development/GLOSSARY.md](development/GLOSSARY.md)：Account / OC / Gate Identity / Player / Actor / Owner / Scope 等核心术语唯一语义
- [development/HUIGUAN_CREATOR_ROLLOUT](development/HUIGUAN_CREATOR_ROLLOUT.md)
- [development/LAB_ACCOUNT_BROKER](development/LAB_ACCOUNT_BROKER.md)
- [development/NAMING_AND_CONTRACTS.md](development/NAMING_AND_CONTRACTS.md)：变量、API、数据库、环境变量命名与历史兼容字段迁移规则
- [development/gallery-search-pagination](development/gallery-search-pagination.md)
- [development/local-onboarding.md](development/local-onboarding.md)：Node 22 / Python 3.12 本地环境、Portal/Cards/会馆/游戏启动矩阵、日志与排障
- [development/module-test-baseline.md](development/module-test-baseline.md)：八个游戏模块的构建、单测、最小交互入口与未验证项基线（Issue #73），含只读诊断脚本
- [operations.md](operations.md)：谁在哪里运行；本机唯一的服务启动路径、端口、香港发布、排障
- [release-workflow](release-workflow.md)
- [统一更新流程](update-system.md)
- [recovery.md](recovery.md)：恢复手册：Git、退役分支、本机运行数据、迁移原件、Release 的副本位置与恢复/演练命令
- [security/README.md](security/README.md)：安全文档索引：现行规则与历史报告的区分、最近一次审计证据的位置

### storage

- [storage/oc-sql-runbook](storage/oc-sql-runbook.md)
- [storage/oc-sql-storage](storage/oc-sql-storage.md)
- [storage/oc-sql-validation](storage/oc-sql-validation.md)
- [shell-navigation-save-matrix](shell-navigation-save-matrix.md)
- [bilibili-toy](bilibili-toy.md)

### production

- [各组制作标准与任务](production/README.md)：美术、UI、动画、音乐、文案、策划、程序、测试与版权各组的标准、首批任务和验收；由策划组维护。
- [production/animation](production/animation.md)
- [production/art](production/art.md)
- [production/audio](production/audio.md)
- [production/design](production/design.md)
- [production/engineering](production/engineering.md)
- [production/general](production/general.md)
- [production/support](production/support.md)
- [production/ui](production/ui.md)
- [production/writing](production/writing.md)
- [卡牌数值后台与功能手册](../apps/cards/docs/card-balance-admin.md)：图鉴卡牌数值编辑、权限、API、备份和恢复。

### 西木会馆

- [管理员审核与登录 IP 留存](../apps/huiguan/README.md#会馆登录-ip-留存)
- [人设保存格式与旧记录兼容](../apps/huiguan/账号系统说明.md)

## 设计与创作参考

图像证据见[设计参考](design-reference/)、[设计系统审计素材](design-system-v2-audit-assets/)、[首页验收素材](homepage-acceptance-assets/)和[界面历史](ui-history/)。大图的原路径和取用方式见[文档资产归档](archive/docs-assets-20261206.md)。

- [design/lingxi-design-system](design/lingxi-design-system.md)

### design

- [网页 UI 优化 1.0 交接](design/ui-optimization-1.0/README.md)：39 个网站入口的源码映射、定版参考 CSS、排版样张和全量实施验收规范
- [design/ui-optimization-1.0/pages](design/ui-optimization-1.0/pages.md)
- [design/ui-optimization-1.0/spec](design/ui-optimization-1.0/spec.md)

### design-reference

- [design-reference/README.md](design-reference/README.md)

### worldview-audit

- [worldview-audit/README.md](worldview-audit/README.md)
- [worldview-audit/audit-report](worldview-audit/audit-report.md)
- [worldview-audit/copy-debt](worldview-audit/copy-debt.md)
- [worldview-audit/decisions](worldview-audit/decisions.md)
- [worldview-audit/glossary](worldview-audit/glossary.md)
- [worldview-audit/style-guide](worldview-audit/style-guide.md)

### 项目鸣谢

- [项目鸣谢/感谢各位](项目鸣谢/感谢各位.md)

### 设计审计与方案

- [design-system-v2-audit-and-architecture-proposal](design-system-v2-audit-and-architecture-proposal.md)

## 历史记录与阶段性验收

这些报告、截图和交接保留写作当时的状态。核对版本、部署和服务状态时，以实际代码、运行状态和现行手册为准。

### 跨模块报告与交接

- [SESSION_HANDOFF](SESSION_HANDOFF.md)
- [access-and-bandwidth-20261019](access-and-bandwidth-20261019.md)
- [account-character-save-boundaries-20261020](account-character-save-boundaries-20261020.md)
- [domain-readiness](domain-readiness.md)
- [multiplayer-readiness-20261020](multiplayer-readiness-20261020.md)
- [release-architecture-v2](release-architecture-v2.md)
- [zszm-flow-integration](zszm-flow-integration.md)
- [zszm-identity-and-save-map](zszm-identity-and-save-map.md)
- [zszm-journal-loop-check](zszm-journal-loop-check.md)
- [zszm-loading-audit](zszm-loading-audit.md)
- [zszm-startup-performance-spec](zszm-startup-performance-spec.md)

### ai-handoff

- [ai-handoff/CLAUDE_FRONTEND_VISUAL_COMPONENTS](ai-handoff/CLAUDE_FRONTEND_VISUAL_COMPONENTS.md)
- [ai-handoff/CODEX-卡牌后端数据合并对接](ai-handoff/CODEX-卡牌后端数据合并对接.md)
- [ai-handoff/CODEX_AFTER_RESET](ai-handoff/CODEX_AFTER_RESET.md)
- [ai-handoff/CODEX_DEPLOY_20261021](ai-handoff/CODEX_DEPLOY_20261021.md)
- [ai-handoff/CURRENT_PRIORITIES](ai-handoff/CURRENT_PRIORITIES.md)
- [ai-handoff/DAY100_CLAUDE_HANDOFF](ai-handoff/DAY100_CLAUDE_HANDOFF.md)
- [ai-handoff/DEPENDENCY_MAP](ai-handoff/DEPENDENCY_MAP.md)
- [ai-handoff/DIRTY_WORK_MAP](ai-handoff/DIRTY_WORK_MAP.md)
- [ai-handoff/DOC_TRUTH_MAP](ai-handoff/DOC_TRUTH_MAP.md)
- [ai-handoff/HK_RELAY_AND_PORTAL_CPU_FOR_SOL](ai-handoff/HK_RELAY_AND_PORTAL_CPU_FOR_SOL.md)
- [ai-handoff/LOCAL_AGENT_HANDOFF](ai-handoff/LOCAL_AGENT_HANDOFF.md)
- [ai-handoff/LOCAL_AGENT_REPORT](ai-handoff/LOCAL_AGENT_REPORT.md)
- [ai-handoff/NETWORK_TUNING_FOR_GPT](ai-handoff/NETWORK_TUNING_FOR_GPT.md)
- [ai-handoff/PROJECT_TRUTH](ai-handoff/PROJECT_TRUTH.md)
- [ai-handoff/README.md](ai-handoff/README.md)
- [ai-handoff/WORLD-JOURNAL](ai-handoff/WORLD-JOURNAL.md)
- [ai-handoff/zszm-opening-music](ai-handoff/zszm-opening-music.md)

### archive

- [archive/legacy-adventure-20261023](archive/legacy-adventure-20261023.md)

### changelog

- [changelog/PRODUCTION_CHANGES_20261026](changelog/PRODUCTION_CHANGES_20261026.md)
- [changelog/hk-drift-20261026](changelog/hk-drift-20261026.md)
- [changelog/hk-drift-20261030](changelog/hk-drift-20261030.md)
- [changelog/hk-drift-20261107-fan-review-sync](changelog/hk-drift-20261107-fan-review-sync.md)
- [changelog/hk-drift-20261108-release-parity](changelog/hk-drift-20261108-release-parity.md)
- [changelog/hk-drift-20261113](changelog/hk-drift-20261113.md)

### design

- [design/2026-11-25-redesign/PROGRESS](design/2026-11-25-redesign/PROGRESS.md)

### maintenance

- [maintenance/archive/README.md](maintenance/archive/README.md)
- [maintenance/homepage-build-and-dirty-audit-2026-10-10](maintenance/homepage-build-and-dirty-audit-2026-10-10.md)
- [maintenance/repository-cleanup-2026-10-10](maintenance/repository-cleanup-2026-10-10.md)
- [maintenance/system-audit-and-release-2026-10-14](maintenance/system-audit-and-release-2026-10-14.md)

### performance

- [performance/cards-entry-92](performance/cards-entry-92.md)

### security

- [security/ANTI_SCRAPING_SECURITY_RECHECK_20261019](security/ANTI_SCRAPING_SECURITY_RECHECK_20261019.md)
- [security/LUNA6-PRODUCTION-RESTORE-20261024](security/LUNA6-PRODUCTION-RESTORE-20261024.md)
- [security/SECURITY_BASELINE_REPORT](security/SECURITY_BASELINE_REPORT.md)
- [security/STAGE1_5_PRODUCTION_VERIFICATION](security/STAGE1_5_PRODUCTION_VERIFICATION.md)
- [security/STAGE1_6_OPERATIONAL_HARDENING](security/STAGE1_6_OPERATIONAL_HARDENING.md)
- [security/STAGE1_8_1_RELEASE_RECOVERY](security/STAGE1_8_1_RELEASE_RECOVERY.md)
- [security/STAGE1_8_2_EPERM_HOLDER](security/STAGE1_8_2_EPERM_HOLDER.md)
- [security/STAGE1_8_3_HOTFIX_PROVENANCE](security/STAGE1_8_3_HOTFIX_PROVENANCE.md)
- [security/STAGE1_8_3_RELEASE_CANDIDATE](security/STAGE1_8_3_RELEASE_CANDIDATE.md)
- [security/STAGE1_8_3_RELEASE_CHECKLIST](security/STAGE1_8_3_RELEASE_CHECKLIST.md)
- [security/STAGE1_8_ANTI_SCRAPING_PRODUCTION](security/STAGE1_8_ANTI_SCRAPING_PRODUCTION.md)
- [security/STAGE1_REMEDIATION_REPORT](security/STAGE1_REMEDIATION_REPORT.md)
- [security/WEB_CHECK_OUTSIDE_IN_REPORT](security/WEB_CHECK_OUTSIDE_IN_REPORT.md)
- [security/ZSZM-RECOVERY-20261024](security/ZSZM-RECOVERY-20261024.md)
- [security/csp-observation-20261016](security/csp-observation-20261016.md)
- [security/csp-observation-stage1.6](security/csp-observation-stage1.6.md)
- [security/operations-security](security/operations-security.md)

### ui-history

- [ui-history/2026-10-14-after/README.md](ui-history/2026-10-14-after/README.md)
- [ui-history/2026-10-14-before/README.md](ui-history/2026-10-14-before/README.md)

### 工作区外的研究资料

以下两份资料位于本机工作区的 `labs/iridescently-labs/research/`，路径以 `repo/` 检出为基准。

- [生命模拟研究](../../labs/iridescently-labs/research/doc/zszm-life-research/00-index.md)：研发资料在工作区 `labs/iridescently-labs/research/`，不属于仓库；链接按 `repo/` 检出的位置写，只用于本机阅读。
- [玩家与自主生命：Build-vs-Adopt](../../labs/iridescently-labs/research/doc/zszm-life-research/33-gameplay-systems-build-vs-adopt.md)：玩法系统的源码筛选、复用边界与下一实验。
