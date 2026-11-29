# 众生牌录开场：先给门景首帧，再预热门庭

[#92](https://github.com/iridescent1208234593-debug/Gate-of-All-Beings/issues/92)。基线：`5209d4989cc0566fb84dd5e5ad5cfb296cde4285`。这里测试的是众生牌录开场，不是冬冬小游戏入口。

原版在挂载后马上读取预缓存清单，并以 idle callback 导入 GameApp、ModeHall。浏览器进入 idle 不代表下载链路空闲，冷加载时三个请求都早于首帧。改版在 3D 首帧或 2D 回退开始后照常预热。在玩家等待前主动跳过，或六小时内回访时，仍走立即进入/预热路径；不改动画时间轴、音频、素材和账户数据。离开开场页面会取消未执行的预热回调。

## 产物

以下为 Vite/Rollup 报告，十进制 kB：

| JavaScript | 基线（压缩前 / gzip） | 优化后 |
| --- | ---: | ---: |
| 入口 | 278.19 / 91.39 | 278.51 / 91.49 |
| 门景渲染器 | 585.13 / 154.04 | 585.13 / 154.04 |
| GameApp | 251.30 / 69.14 | 251.30 / 69.14 |
| ModeHall | 14.51 / 6.10 | 14.51 / 6.10 |
| 图鉴数据 | 469.87 / 125.63 | 469.87 / 125.63 |

门景的 500 kB 构建警告仍存在。未人为拆开渲染器，因为它是首帧必需的动态块；此改动针对非首帧依赖的请求时序，不以 bundle 字节数判定收益。

## 实测

Windows 11，Node 24.18.0，Playwright 启动本机 Chrome，SwiftShader；本机 HTTP 服务返回 gzip 并模拟游客/完整账号。每场景新浏览器上下文、禁用 HTTP 缓存，CDP 设 90 ms 延迟、1.6 Mbps 下载、2 倍 CPU 限速。桌面 1366×900；移动模拟 844×390 横屏，从实际 iframe 读取性能标记。不是外部线路或物理手机结果。表中是同一台机器的一组配对样本，不是量产延时 SLA。

| 场景 | 首帧 原版→改版（秒） | 动画开始键至门庭 原版→改版（秒） | 实际验证 |
| --- | ---: | ---: | --- |
| 完整资料，观看开场并推门 | 2.68→2.10 | 6.34→6.57 | 进入门庭 |
| 新游客跳过、填写资料、跳过门前 | 2.67→2.11 | 不计操作时间 | 确认人类种族、边框并进入门庭 |
| 五小时前已进入 | 不重播 | 直接门庭 2.20→2.31 | 未出现开场 |
| 移动端完整资料 | 3.53→2.99 | 6.48→6.55 | iframe 内进入门庭 |

Resource Timing 中，三个冷开场在首帧前均发起过清单、GameApp、ModeHall 请求；改版三个路径均为 0，且三项仍在首帧后请求。三个冷开场首帧前开始下载的 JS 编码体积由约 345 kB 降为约 256 kB；其中包含首帧渲染器。门庭切入时间的小幅差别以样本显示，不宣称所有流程变快。浏览器没有捕获到运行时页面错误。

复现：在仓库根装既有 Playwright 和 workspace 依赖（`npm ci`，`npx playwright install chromium`，及 `npm ci --prefix apps/cards`）。基线与当前分支分别构建（在 `apps/cards` 下）：

```sh
node node_modules/vite/bin/vite.js build --base /app/modules/cards/ --outDir <absolute-output-dir> --emptyOutDir
npm run check:game
npm test
```

在仓库根对每份产物运行。可设 `CARDS_CHROMIUM` 指向已安装的 Chromium/Chrome。基础构建不传断言开关；测试修复版时加 `--assert-priority` 检查实际资源顺序。

```sh
node apps/cards/tests/entry-performance.cjs <baseline-output>
node apps/cards/tests/entry-performance.cjs <candidate-output> --assert-priority
```

实测 TypeScript 游戏检查通过，卡牌单测 82/82。未用真实账户、生产存档或线上环境。
