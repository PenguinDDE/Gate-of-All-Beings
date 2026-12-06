# 牌录（众生之门）现状

更新：2026-12-06。本文合并 `zszm-flow-integration`、`zszm-identity-and-save-map` 与 `zszm-journal-loop-check` 的现行内容；数字与结论来自 2026-10-16 至 10-23 的源码和验证记录，未重新实测线上。存档归属的发布细节见 [game-save-ownership.md](game-save-ownership.md)，启动性能见 [zszm-performance.md](zszm-performance.md)。

## 入口与流程

生产前端是 `apps/cards`，由统一壳按 `/app/modules/cards/` 挂载。`GameShell.tsx` 保留 `EntryGate.tsx`，并保留 760ms 的退场动画。

| 进入时资料 | 流程 |
| --- | --- |
| 完整 | EntryGate → 760ms → 资料路由 → 门场景 → 推门/灵逸散/闪白 → 门庭 |
| 不完整 | EntryGate → PlayerOnboarding → 保存 → 门场景 |
| 6 小时内回访 | 直接门庭 |

门场景期间继续读取资料并预加载下一屏；下一屏只在闪白后半段显现，此前隐藏且 `inert`，不挂站点栏。初始化依次为：改名 → 种族树 → 头像/头像框 → 人类快捷确认或自定义种族 → 设置/拍摄 → 保存 → 门庭。

初始化源在 `<工作区>\labs\original-ui-version\src`，已迁入 `src/onboarding`，只带 `assets_final` PNG。`PlayerProfileProvider` 是唯一的 React 资料 owner；登录用户通过 `/api/gate/identity`（Blob/multipart）读写，匿名用户使用 `sessionStorage['zszm.gateIdentity.v1']`。换号时重新读取而不迁移草稿；新客户端提交 `expected_owner`，不匹配返回 409。OC 导入是复制，不回写 OC 表。

## 身份与资料归属

五类对象分开保存，不互相冒充：

| 对象 | owner / 落点 |
| --- | --- |
| Account | `(kind, uid)`，会馆 `users.db`；`kind` 为 `local` 或 `usso` |
| Account Avatar | `users.db` 的 `account_profiles` |
| OC | `apps/huiguan/characters.json`，经 `services/platform/oc_store.py` 在单个 `Store.transaction()` 内读写 |
| Gate Identity | 登录用户 `account_profiles.gate_identity_json`；访客仅当前 origin 的 sessionStorage |
| Game Save | 各玩法自管，见下表 |

SSO 使用会馆 session 和 `hx_sso` Cookie（`.iridescently.xyz`，HttpOnly、SameSite=Lax、Secure，7 天）。主站/OC 返回 `uid`，会馆/Cards 返回 `user_id`，前端统一读 `user.user_id ?? user.uid`，后端使用 `{kind, user_id}`；localhost 没有域名 Cookie，不能按生产 SSO 验收。

Gate Identity 字段：`schema_version=1`、`display_name`（trim 后 ≤60）、`species_name`（trim 后 ≤100）、`avatar_asset_id`（`/assets/uploads/<hash>.<ext>`）、`avatar_frame_id`（≤80）、`avatar_mode`（`default` / `upload` / `account` / `oc`）、`source_oc_id`。登录用户头像存会馆 `assets/uploads`，是公开静态 URL；访客资料只属于当前 origin 和会话，不自动迁移为账户资料。

## 存档分布

| 玩法 / 资料 | 位置 | 账户归属 |
| --- | --- | --- |
| Cards / Slay 共同旅途 | IndexedDB `iridescently-game-v1/records` 的 `profile`、`mode:cards`、`mode:slay` | 同源设备进度，不自动归属登录账户 |
| Cards 摘要 | localStorage `iridescently.save.v1` 的 `m:cards:summary` | 仅恢复用，不覆盖主存档 |
| 浅滩 | `sessionStorage['zszm.shore.v1:<kind>:<user_id>']` 或匿名键 | 会话级 |
| 经营 | 本地 `m:management:lingjing-huiguan-save-<uid>` / guest；云端 `game_saves (kind, uid, 'management')` | 本地或云存档 |
| Softie | 云端 `game_saves (kind, uid, 'softie')` | 云存档 |
| 生态 | localStorage `m:ecology:zszm-ecology-v2` | 浏览器级 |
| 聚灵 | 服务端 `save.db` | 服务级全局 |
| Gallery appearance | 本地存储键 | 浏览器级 |

云存档主键为 `(kind, uid, scope)`，`SCOPES=("management","softie")`，单槽上限 8 MiB；旧 `game_saves.json` 只读导入并隔离歧义记录，详见 [game-save-ownership.md](game-save-ownership.md)。Cards 与 Slay 的共享数据契约（角色、灵卡、资源账本、事务）见 [game-data-merge.md](game-data-merge.md)。

## 门庭、模块与音乐

门庭是 `#home`，入口清单来自 `apps/shell/portal.json`。主要路径：`#shore`、`#adventure`、`#management`、`#ecosystem`；模块壳地址为 `/app/shell/m/<key>`。同行者选择已移到 `#adventure`，不再依赖 run 状态；射击试玩 `/playtest/shengsheng-shoot/` 由门户分发。

门前音乐可选自动（延长版）、配乐 1、配乐 2、静音，选择保存在本地；`?bgm=split` 仅开发用。音乐持续到推门后的 2.1s 闪白起点，常量是 `DOOR_MUSIC_SWITCH_MS`。森林场景图为 `packages/shared-ui/lxh/scenes/deep-forest-moss.png`。

## 本地开发与发布

`python tools/runtime/local-runtime.py start` 只起 loopback：portal 8080、Cards OAuth 5174、card balance 5178、Juling 5177、Spirit 4173。Cards 开发页在 5195，API 在 5194；Vite 代理到 8080。`npm run build:cards` 只写 `candidate/cards`，不激活发布；封存与切换按 [release-workflow.md](release-workflow.md)。

## 验证记录

- 2026-10-23：`check:game`、`tsc`、`build:cards` 通过；新玩家/完整资料/6 小时回访/Skip/Esc/Enter/reduced-motion/重看均走通；1440×900 与 390×844 无横向溢出；闪白 2.1s、3.4s 进入下一屏；console 无 error；`visibilitychange` 暂停并恢复。宽屏锚点修复后左移 33px。截图在 Operations archive `zszm-door-20261023`。
- 2026-10-17：初始化草稿 2/2、身份 API 7/7、卡牌核心 22/22、门户 51/51；71 个资源哈希一致；字体约 15MB，尚未子集化。
- 2026-11-10：`npm run verify:journal-loop`（Playwright + Edge，1280×900，`3a02c7b`）通过出发、结算、照料、续读四步，结果 passed 5 / failed 0。它只验证主循环，不评价玩法质量，也不覆盖真机。

## 已知边界与风险

- `apps/www/server.py::_is_admin` 仍把裸 `uid` 与白名单比较，未先要求 `kind`，并接受 `kind == 'admin'`。这是账户风险，不应复制到新接口。
- 旧云存档按裸 uid 读写的实现已修但未发布；线上是否已切换以发布记录为准。
- 新客户端只在发起写请求时带 `expected_owner`，旧客户端可以不带；不能把该字段当成全量权限合约。
- 玩法存档没有统一的账户归属：Cards/Slay 是同源设备进度，生态、聚灵、Gallery 各自为政。跨设备或换浏览器前先导出。
- 访客资料不会自动合并到登录账户；换号后旧草稿不会跟随。
- 头像上传是公开静态 URL，不能当作私密内容。
- 低端真机帧率、跨设备一致性、方向锁和音频人耳验收仍未覆盖。

## 维护入口

| 改动 | 文件 |
| --- | --- |
| 入口、退场、门景 | `apps/cards/src/components/EntryGate.tsx`、`DoorScene.tsx`、`GameShell.tsx` |
| 初始化 | `apps/cards/src/onboarding/` |
| 资料与身份 | `PlayerAvatar.tsx`、`PlayerProfileProvider.tsx`、`PlayerIdentity.tsx` |
| 门庭与模块 | `ModeHall.tsx`、`ShoreMode.tsx`、`apps/shell/portal.json` |
| 身份 API / OC | `services/platform/account_profile.py`、`services/platform/oc_store.py`、`apps/huiguan/server_huiguan.py` |
| 共同旅途数据 | `packages/shared-data/`、`packages/shared-session/` |
| 启动性能 | `tools/ops/perf/zszm-startup.mjs` |
