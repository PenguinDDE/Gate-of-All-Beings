# 文档索引

众生之门的工程与创作文档。项目总览见[仓库首页](../README.md)。每个目录的 README 说明该目录是现行还是历史；历史文件只代表写作当天。

发布从[发布流程](release-workflow.md)进入，安全规则从[安全索引](security/README.md)进入。

## 现行规则与数据契约

- [repository-layout.md](repository-layout.md)：仓库布局、2026-10-26 重构的旧→新路径对照、外部运维入口
- [workspace.md](workspace.md)：本机工程工作区：目录角色、manifest、存储根与运维根
- [architecture.md](architecture.md)：整体架构：统一入口、壳 SPA、模块 embed 协议、构建管线、发布边界
- [architecture/README.md](architecture/README.md)：环境隔离审计
- [LEGAL.md](LEGAL.md)：许可与权利边界
- [auth.md](auth.md)：hx_sso、会馆账号、OAuth、账号找回
- [api.md](api.md)：会馆、卡牌、聚灵、软乎乎、统一入口代理
- [database.md](database.md)：世界观库、用户库、IndexedDB、SQLite、统一存档
- [hooks.md](hooks.md)：embed、dispose、portal.json、构建与扩展点
- [networking.md](networking.md)：联机现状与预留接口
- [game-save-ownership.md](game-save-ownership.md)：云存档 `(kind, uid, scope)`、迁移与回滚
- [shell-navigation-save-matrix.md](shell-navigation-save-matrix.md)：门庭 8 个模块的导航与存档回归矩阵
- [game-data-merge.md](game-data-merge.md)：共同旅途：角色、灵卡、资源账本与 IndexedDB 事务
- [zszm-current-state.md](zszm-current-state.md)：牌录入口、身份、存档分布与验证记录
- [zszm-performance.md](zszm-performance.md)：牌录启动预算、基线、harness 与待办
- [account-progress-and-leaderboards.md](account-progress-and-leaderboards.md)：账户进度与排行榜
- [storage-runtime-writers.md](storage-runtime-writers.md)：存储运行期写入者与停机边界
- [assets.md](assets.md)：素材来源、构建与发布
- [asset-registry.md](asset-registry.md)：素材登记

### 安全规则

- [security/README.md](security/README.md)：现行安全规则与历史报告的分层入口

## 开发、测试与操作手册

- [development/README.md](development/README.md)：AI 开发、分支、CI、术语、命名、本地环境与模块测试基线
- [storage/README.md](storage/README.md)：OC SQL 迁移、存储与校验手册
- [operations.md](operations.md)：谁在哪里运行、本机服务启动路径、端口、香港发布与排障
- [release-workflow.md](release-workflow.md)：源码/候选/封存/指针切换、回滚、本地运行与统一更新入口
- [recovery.md](recovery.md)：Git、退役分支、运行数据、迁移原件与 Release 的恢复
- [security/README.md](security/README.md)：安全文档索引
- [performance/README.md](performance/README.md)：卡牌入口与牌录启动性能

### production

- [production/README.md](production/README.md)：美术、UI、动画、音乐、文案、策划、程序、测试与版权各组标准
- [production/animation.md](production/animation.md)
- [production/art.md](production/art.md)
- [production/audio.md](production/audio.md)
- [production/design.md](production/design.md)
- [production/engineering.md](production/engineering.md)
- [production/general.md](production/general.md)
- [production/support.md](production/support.md)
- [production/ui.md](production/ui.md)
- [production/writing.md](production/writing.md)
- [卡牌数值后台与功能手册](../apps/cards/docs/card-balance-admin.md)

### 西木会馆

- [管理员审核与登录 IP 留存](../apps/huiguan/README.md#会馆登录-ip-留存)
- [人设保存格式与旧记录兼容](../apps/huiguan/账号系统说明.md)

## 设计与创作参考

- [design/README.md](design/README.md)：灵曦设计系统与网页 UI 优化 1.0
- [design-reference/README.md](design-reference/README.md)：视觉参考与原型；大图原路径见[文档资产归档](archive/docs-assets-20261206.md)
- [worldview-audit/README.md](worldview-audit/README.md)：世界观审计：报告、文案债、决策、术语与风格
- [项目鸣谢/README.md](项目鸣谢/README.md)：共创与支持名单
- [design-system-v2-audit-and-architecture-proposal.md](design-system-v2-audit-and-architecture-proposal.md)：设计系统 v2 审计与架构提案
- [bilibili-toy.md](bilibili-toy.md)：西木会馆 × B站 Toy 接入方案（平台规则以官方为准）
- [ui-history/README.md](ui-history/README.md)：历史 UI 截图说明（原图已归档）

## 历史记录

这些报告、截图和交接保留写作当时的状态。核对版本、部署和服务状态时，以实际代码、运行状态和现行手册为准。

- [archive/README.md](archive/README.md)：退役说明、旧交接、发布架构 v2 与资产归档
- [changelog/README.md](changelog/README.md)：生产变更、漂移、审计、设计进度与 AI 交接
- [changelog/security/README.md](changelog/security/README.md)：日期化安全复查与恢复记录
- [changelog/ai-handoff/README.md](changelog/ai-handoff/README.md)：2026-10-17 至 10-21 的 Agent 交接
- [maintenance/README.md](maintenance/README.md)：维护归档索引
- [performance/cards-entry-92.md](performance/cards-entry-92.md)：卡牌入口性能（Issue #92）
- [domain-readiness.md](domain-readiness.md)：域名 readiness 的历史判断
- [ai-handoff/README.md](ai-handoff/README.md)：最近一次交接（2026-10-23 开场音乐）

### 工作区外的研究资料

以下两份资料位于本机工作区的 `labs/iridescently-labs/research/`，路径以 `repo/` 检出为基准。

- [生命模拟研究](../../labs/iridescently-labs/research/doc/zszm-life-research/00-index.md)：研发资料，不属于仓库；链接只用于本机阅读。
- [玩家与自主生命：Build-vs-Adopt](../../labs/iridescently-labs/research/doc/zszm-life-research/33-gameplay-systems-build-vs-adopt.md)：玩法系统的源码筛选、复用边界与下一实验。
