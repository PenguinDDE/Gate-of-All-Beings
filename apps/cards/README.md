# 众生之门

新成员完整环境、非生产存储、Portal/会馆联调、停止步骤和实测矩阵见[本地开发环境与启动矩阵](../../docs/development/local-onboarding.md)。

正式前端源码：3D 门景开场经原有 760ms 退出后进入程三一老师绘制的分层门场景，再按玩家资料进入初始化或统一门庭；6 小时内回访仍直接进入门庭。卡牌历练是其中一个模式。线上入口为 `https://zszm.iridescently.xyz/`，本轮集成仅写工作源码和候选，尚未发布。

## 本地运行

在本目录安装依赖后运行 `python server.py`（默认 5174）和 `npm run dev`（默认 5173）。需要根门户提供共享静态资源和成熟模块时，另按根 README 启动门户。无须为玩家初始化配置 Gemini key，也不要将密钥写入源码。

端口冲突时可以单独指定：`PORT=5194` 启动 Python API，`ZSZM_DEV_API_TARGET=http://127.0.0.1:5194` 配合 Vite `--port 5195 --host 127.0.0.1`。这些环境变量在 PowerShell 使用 `$env:变量名='值'` 设置。生产构建通过根目录 `npm run build:cards` 写候选，不等于发布。

## 新版流程与维护边界

- `src/gate/EntryGate.tsx`：保留正式门景、Skip、进度、颜色、缩放；右上声音控件提供自动 / 两首配乐 / 静音选择。
- `src/gate/DoorScene.tsx` / `door-scene.css`：复用只读门原型的定稿 7 层、灵图和遮影素材，实现 20% 垂直锚点、鼠标视差、水面 SVG 扰动、门洞光尘、萤火、灵逸散和闪白；减少动态效果时只淡入下一屏。跳过可直接进入下一屏，Esc 也可跳过。
- `src/gate/door-assets/`：从只读原型 `assets_final/` 复制的 9 张 PNG。构建只读工程内素材；原图保持透明 PNG，未做有损转换。
- `src/gate/OpeningMusic.tsx`：跨开场与门庭持续播放的配乐控制器；默认「自动」使用延长版，选曲淡化切换、静音记忆与 `?bgm=split` 开发比较模式。门场景前段维持门前音乐，推门后 2.1 秒（闪白开始）切到进门后段落；时机常量在 `DoorScene.tsx`。
- 配乐署名：小废物 老师。两份 MP3 源自门原画原型的 `原型/audio/`（原件在 `E:\资产\众生之门项目组原件资产\01-场景原画\门庭石门_程三一\原型\audio\`；WAV 原档在 `08-音乐\开场配乐_小废物\`，2026-11-03 起按「内容_作者」改名并写入作者元数据，音频数据未改），迁入副本与原型文件 SHA-256 相同。
- `src/gate/GameShell.tsx`：开场 → 门场景 → 资料不完整者初始化 / 已完成者门庭。资料读取和游戏模块预加载与开场并行；门场景期间下一屏隐藏、不可操作，失败提示在进入后可重试。最近回访及显式返回开场规则由该文件统一控制。
- `src/onboarding/`：已验收原型的改名、种族树、头像列表、种族确认与设置/拍摄。没有复制原型开场或整站入口；参见本目录 README。
- `src/game/PlayerProfile.tsx`：已确认玩家资料唯一 React owner；设置、HUD、门庭和浅滩共同读取，账户/OC 仍为独立实体。
- `src/game/ModeHall.tsx`、`MODES.md`：从 `apps/shell/portal.json` 读取玩法清单；模式及路由的实际映射见 MODES.md。
- `src/game/ShoreMode.tsx`、`shore/`：原型浅滩作为独立小游戏，退出回门庭。
- `src/game/PlayerIdentity.tsx`：保留已有高级编辑、OC 导入和裁切；保存后更新同一 provider。

整合、来源、验证和未发布边界见 [集成记录](../../docs/zszm-flow-integration.md)；身份与存档边界见 [数据关系](../../docs/zszm-identity-and-save-map.md)。

入世历练与重生之门已接入共同旅途数据层：角色使用 SQLite 的有效 ID，资源和完整玩法快照进入统一 IndexedDB；旧档首次读取时迁入。门庭资源栏与「共同旅途」可查共享进度、439 名角色、168 个灵卡定义并导出。数据契约、迁移规则与其他小游戏接入方式见[合并 README](../../docs/ai-handoff/README.md)。这是本地源码与候选的实现状态，尚未发布。

## 在统一工作区中的位置

> 本仓库位于统一工作区 `apps/cards/`。总览见 [根 README](../../README.md)，架构/数据库/API 见 [docs/](../../docs/)。

- 运行：`npm run dev`（5173）；OAuth 代理 `python server.py`（5174）；统一门户数值配置 API 由 `vite preview`（5178）提供，先运行 `npm run build` / 门户模块构建。
- 构建挂载：`node tools/build/build-modules.mjs`（base `/app/modules/cards/`）；统一壳内以 React `createRoot` 无 iframe 挂载。
- 顶栏：进入门庭后挂载站点全局栏 `@lxh/shared-ui/site-nav.js`（品牌标、三站切换、账户由它负责，开场和玩家初始化时不显示）；本应用只渲染其下的米白本地栏：页签 + 「开场」「玩法说明」「形象」。样式在 `src/game/header.css`，挂载时机在 `src/gate/GameShell.tsx`。
- 加载：资料、存档和各视图的等待一律用共享 `.qc-loading`，在内容位置显示细进度线与说明，不另起全屏加载页；开场播放时空闲预取 `GameApp` / `ModeHall`。出错时不能停在加载线：视图由 `src/components/LoadBoundary.tsx` 兜住（分包失败给「重新加载页面」，渲染出错另给「重试」），自管的读取失败用同文件的 `LoadError`。开发时 `vite.config.ts` 把 `index.html` 里线上的 `design-system.css` 换成工作区 `apps/huiguan/design-system/` 源码，构建产物不变。
- 开场入口与 Skip：`src/gate/GameShell.tsx`、`src/gate/EntryGate.tsx`；正常进入和 Skip 复用同一淡出转场。进度/拖动/Skip 控件契约来自 `@lxh/shared-ui/lxh-intro.js` 与 `intro-controls.css`，场景状态由本模块维护。入场左上角使用主站 `/assets/iridescently-mark.png`（像素坐标系品牌标的 PNG 副本，源文件 `packages/shared-ui/brand/iridescently-mark.svg`）。原型融合取舍见 [入场 UI 集成记录](docs/entry-ui-integration.md)。`/api/sso-user` 是右上角账户状态的唯一来源，登录入口转到会馆 SSO；返回本页时会重新读取共享会话。
- 开场右上角的声音与语言按钮属于同一个 `.gate-tools` 控件组。主站 `assets/site-language.js` 通过 `.gate-language-host` 挂载语言按钮；入口组件尚未渲染时延迟挂载，不能退回到独立的 fixed 右上角按钮。
- 主游戏首页模块入口在 `src/game/GameApp.tsx`；灵境会馆复用 `ManagementPanel`，聚灵从统一壳路由 `/app/shell/m/juling` 打开。旧独立场景选择应用已移除；正式开场用 `src/embed/gateEmbed.ts` 驱动全屏门景、进度、主题和缩放，WebGL 降级场景与主游戏仍复用 `ReferenceScene2D.tsx`、`ReferenceScene3D.tsx` 和 `sceneModel.ts`。
- 存档：IndexedDB `iridescently-game-v1` 的 `mode:cards` 为主，资源/角色进度在共享 profile；`zszm-adventure-v1` 为只读迁入来源，`m:cards:summary` 仅是摘要。身份资料仍使用原有会馆用户库，与本地旅途分离。
- API：旧 Cards OAuth `/api/login` 保留为 410 停用响应；`/api/sso-user`、`/api/gate/identity` 与 `/api/gate/ocs` 使用会馆共享 `hx_sso`，不创建第二套账户状态。
- 身份资料：账号使用 `(kind, uid)` 隔离。Gate Identity 保存于会馆 `users.db.account_profiles.gate_identity_json`；OC 仍在会馆 `characters.json` 每条记录的 `data` 中。导入 OC 是经用户确认的一次字段复制，不保持同步，种族名称为自由文本。账户头像、OC 头像和 Gate 头像彼此独立；API / 资源细节见 `apps/huiguan/README.md` 的“账户、OC 与众生之门形象”。
- 测试：`npm test`、`npm run check:game`。

## 六系试炼与共创

从「众生牌录 → 打开六系试炼」进入七层独立试玩。御灵是基础，选择本命五行后可另修大系；看房间环境与敌方意图，再决定留灵力、精进旧牌还是换法宝。本局不会占用会馆日程、改动共同旅途或上报排行榜，刷新不续档。

- [共创与数值工作簿（Excel 公开版）](docs/cocreation/众生牌录_共创与数值方案_v4_公开版.xlsx)：239 个牌池条目，另有玩法介绍、六系构筑、五行相生相克矩阵、实装环境和系统数值。蓝色为建议栏，保留基线列供对照；工作簿不会自动写回游戏。
- [规则、构筑及模拟结果](docs/six-school-roguelike.md)：v1–v4 的实现和验证范围。相克关系与环境加成分开；v4 试炼未实装按敌人元素计算相克伤害。
- 公开构建与工作簿使用文字占位，不包含团队原画或衍生图；有图内测版须通过组内授权渠道传递。
- 本地验证：`npm run check:game`、`npm test`、`npm run test:backend`、`npm run balance:six-school -- --runs 100`（从 `apps/cards` 运行）。

## 卡牌数值管理

六系肉鸽试炼的系别、调研、数值后台与模拟命令见[六系试炼策划](docs/six-school-roguelike.md)。

在本机打开 `#collection` 图鉴后，可编辑费用、效果、目标、出牌条件和使用后消耗；数值配置由本地 Vite API 保存，并与浏览器旅途存档分开。完整操作、效果范围、权限、备份与恢复说明见[卡牌数值后台与功能手册](docs/card-balance-admin.md)。
