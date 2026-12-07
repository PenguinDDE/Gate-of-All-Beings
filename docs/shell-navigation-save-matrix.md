# #95 门庭导航与存档回归矩阵

范围：`apps/shell/portal.json` 的 8 个正式游戏模块。`shengsheng-shoot` 和 `dongdong-rescue` 为独立试玩入口；本轮明确排除，不计入八个正式模块。站点链接（包括单独站点的 `spirit`）、未发布入口和 LAB 不在这个矩阵内。

## 操作矩阵

每行公共路径：临时账号 A 从门庭进入指定模块 → 完成可用动作 → 回门庭 → 再进 → 在模块之间前进/后退，再从门庭重入。比较账户显示与操作前后持久状态；切换到另一个临时账号 B 时，账号专属数据不应串用。结算模块另外观察一次主动结算与单纯导航的上报数。路径均以 `/app/shell/m/` 开头。按表中 PASS 验证实际行为；其他预期来自源码，不能视作实测。临时账号 A/B 只用于验证经营存档和 Cards 的形象切换；Cards/Slay 的共同旅途是设备存档，不是私人账号存档。真实生产账号与云端不在实测范围。

| 模块 / 路由尾段 | 进入、状态采样及返回预期 | 真模块本轮状态 |
|---|---|---|
| 众生牌录 `cards`（嵌入） | 门庭出行，完成一局；确认当前账户、牌录和续档按 Cards 本地/已授权存档规则恢复。比较一次结算与纯重入的进度上报 | PASS：林间小径首场战斗经往返后恢复；败北只写一条见闻、发一次结算；换到 B 后形象更新，设备旅途保留 |
| 灵境会馆 `management`（嵌入） | 改建一处或推进一步；按 `saveGame.js` 核对本机作用域及已登录时云存档，单纯重入不可算作再次建造 | PASS：真实构建与临时西木会馆 SQLite，冷后退和 BFCache 均实测 A → B → A。地图宽度分别为 25、24、25，只有两次主动保存及进度上报。 |
| 生态进化 `ecology`（嵌入） | 暂停模拟，记录世界 ID 和 tick；检查 `persistence.js` 的本机生态存档，重入不重建已保存世界 | PASS：真实构建，运行后暂停，冷重入保持同一个世界 ID、暂停状态和已运行时间；SKIP：未确认云端结算契约 |
| 聚灵 `juling`（嵌入） | 进行一次可保存的修炼；核对 `README` 所述 SQLite 进度与前端镜像，重入不可重复领同一次收益 | PASS：真实后端与临时 SQLite，完成一世修炼结算并持久化跨局魂灵与前端镜像 `m:juling:summary`；冷后退、前进与重入不重置魂灵且不重复上报（仅一次结算上报）；SKIP（仅局中续玩）：开场只提供新局，服务持久化的魂灵是全服共享，不是账号存档 |
| 重生之门 `slay`（嵌入） | 进行新局、暂停或结算，核对本地统一存档及待同步队列；纯重入不重复上报 | PASS：进入第一层战斗、确认本地待写队列落盘，往返后用「继续游戏」恢复同一局；败北一次上报，重入无续档残留及重复结算 |
| 灵体互动 `softie`（iframe） | 可用 WebGPU 浏览器更改一个偏好再重入，核对统一存档；不支持者验证兼容性提示另记 | PASS：隔离浏览器真实构建，Spirit 默认入口冷后退及重入均重新挂载；未测 WebGPU、联机和偏好；SKIP：战斗/结算不适用 |
| AEON `aeon`（iframe） | 启动、暂停模拟再回门庭；已见源码记录教程和 2D/3D 选择，不把世界跑局续档当作已实现 | PASS：真实 Creative 模式暂停、2D/3D 切换并往返后偏好保留；SKIP：世界存档未实现，5 分钟限流的进度心跳不等于结算 |
| 罗小黑世界地图 `world-map`（iframe） | 查看一个地点档案，再回门庭或前进/后退；继续保留已实现的主题偏好，不要求恢复上次地点 | PASS：真实构建打开地点条目后，往返与重入保留主题；SKIP：地点面板重开、结算不属现有契约 |

## 可自动执行的 Shell smoke

在实际仓库根目录，用开发环境里已安装的 Playwright + Chromium：

```sh
PLAYWRIGHT_MODULE="$PWD/apps/management/node_modules/playwright" node apps/shell/tests/navigation-save-smoke.cjs
```

若 Playwright 可直接解析则不用 `PLAYWRIGHT_MODULE`。已有 Chromium 时可用 `CHROMIUM_EXECUTABLE` 指定。测试从 checkout 读取真实 Shell 和 portal manifest，在随机 localhost 端口提供 8 个合成模块、合成账户及回合上报。每模块使用独立浏览器上下文，拦截外站请求。验证真实路由、嵌入／iframe分支、返回门庭、前进／后退，以及导航本身不会重置**合成**进度或发送第二条**合成**上报。它不启动真实服务，不访问或写入账号、SQLite 或正式存档。

这也用浏览器后退从门庭返回上一份 Shell 文档，再前进回门庭；每次把实际观测到的
`pageshow.persisted` 打印出来。Playwright 默认禁用往返缓存，可用 `SHELL_SMOKE_BFCACHE=1`
尝试启用；允许缓存不代表浏览器确实采用它。只有日志为 `true` 才算覆盖往返缓存恢复，为
`false` 则是重新加载路径。真模块仍须用临时 `IRIDESCENTLY_ENVIRONMENT=test` 存储逐行完成矩阵；
不要把合成结果替代模块联机或存档验收。

## 临时真实账号与往返缓存

运行 `node apps/shell/tests/navigation-account-bfcache.cjs`。复用构建的 Management、真实 Shell 和会馆登录、Cookie、进度及云存档接口。门庭由测试页提供入口。每轮使用全新的临时 SQLite 和隔离 Chromium。服务绑定本机 8089，符合 Management 的开发连接地址。

Windows Chromium 156.0.8078.4 实测两轮。冷路径的后退和前进都从文档重新加载。缓存轮在同账号后退以及 A 切换到 B 后的后退均观测到 `pageshow.persisted=true`。后一条路径先重新验证登录，再使用 B 重新载入；前进恢复门庭仍是冷导航。两轮进度结果均一致，只有主动保存产生的两次云写入和两次进度上报。

## 真实构建的补充验收（隔离）

Windows Chrome 158：同一个 Shell 入口，启动隔离浏览器资料及随机 loopback 端口。
大厅与账户、云存档、上报服务用测试替身；只给已知的大厅跳转做本地重定向，拦截其他外部请求。不接生产。

- Management（嵌入）：真实构建在模拟账号下由界面暂停、东扩并手动保存。返回大厅、冷后退、前进和重入后，保存的地图宽度及暂停状态一致。全程只观察到一次云保存请求和一次进度上报请求，都是模拟端点。
- Softie（iframe）：真实构建从默认 Spirit 入口加载；冷后退、前进及重入都会再次挂载 Spirit 视图。未验证 WebGPU 实际渲染及联机。默认路由隐藏旧主页的语言偏好控件，所以本次不把 iframe 重挂载算作偏好存档验证。
- Ecology（嵌入）：运行并暂停后，返回、冷后退、前进、重入再退出，保留同一世界 ID 与相同已运行时间，未重建世界。
- AEON（iframe）：修复前进入 Creative 后，AEON 顶部标识覆盖门庭返回链接。改用同源 iframe 后，按钮可点击，2D/3D 切换只重载模块，偏好在往返后仍保持；启动模拟后可暂停。检测到的 AEON 上报只有非结算进度，不把它计为重复结算。
- World Map（iframe）：点开真实地点，再切换主题；冷后退、前进、重入后主题未重置。
- 8/8 合成路径通过；Windows Chrome 158.0.8127.88 本轮实测均为冷重载（没有观测到 BFCache 恢复）。不要以合成路径或单模块独立测试代替真实构建结果。

本轮新增 `navigation-real-cards-slay.cjs`：使用真实模块构建、Shell、共享存档实现和临时 Chromium 上下文，拦截外网，只模拟账户、经营云档、数值读取及上报接口。验证 Cards 与 Slay 的**败北**路径，不代表通关路径已测；Slay 的待写队列测试覆盖正常落盘，不覆盖浏览器崩溃或写入失败。旧 Slay 测试未能进入开局，是隔离测试没有提供 Portal 的 `/design-system/game-nav.js` 路由；新测试提供仓库中的真实文件，未改游戏。

另新增 `navigation-real-juling.cjs`：在临时 `IRIDESCENTLY_STORAGE_ROOT` 下拉起真实 `apps/juling/server.js`（SQLite `save.db`）与本地 Shell 代理，完成一世修炼结算并验证跨局魂灵、`m:juling:summary` 镜像与单次结算上报在冷后退、前进及重入后保持一致。

安装工作区的构建依赖（如使用现有本地缓存，保证工作区包别名指向当前检出），从仓库根目录运行：

~~~powershell
# 在 Windows PowerShell 中先设置临时 test 目录：
$env:IRIDESCENTLY_ENVIRONMENT = 'test'
$env:IRIDESCENTLY_STORAGE_ROOT = Join-Path $env:TEMP ([IO.Path]::GetRandomFileName())
npm run build:modules
node apps/shell/tests/navigation-save-smoke.cjs
node apps/shell/tests/navigation-real-save-smoke.cjs
node apps/shell/tests/navigation-real-cards-slay.cjs
node apps/shell/tests/navigation-real-juling.cjs
~~~

merge-gate / regression 已构建八个候选模块，现有测试步骤直接读取 test 候选目录（#234）。无需引用生产应用、生产 SQLite 或真实存档。

也可以用 `MODULES_DIR` 指向已构建候选模块的父目录。若 Playwright 没有自带浏览器，用 `CHROMIUM_EXECUTABLE` 指向已安装的 Chrome 或 Chromium。
