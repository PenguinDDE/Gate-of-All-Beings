# 牌录（众生之门）启动性能

更新：2026-12-06。本文合并 `zszm-loading-audit`（2026-10-16/17）与 `zszm-startup-performance-spec`（2026-10-17），保留当时的测量口径、预算、已完成修复和待办。之后没有复测，线上数字以新的 harness 报告为准。

## 预算与基线

测量口径：Fast 4G（9 Mbps、150ms RTT）、CPU 4× 降速、Chrome 155、1440×900，取 3 次中位数。2026-10-17 基线：

| 指标 | 预算 | 基线 | 结果 |
| --- | ---: | ---: | --- |
| 门景首帧 | ≤2.5s | 2.9s（2.4–4.4s） | 超标 |
| 首帧前 JS | ≤250KB | 231.7KB | 通过 |
| 跨子域阻塞请求 | 0 | 4 | 超标 |
| 新玩家初始化总传输 | ≤1.5MB | 15.34MB | 严重超标 |
| 热缓存进门庭 | ≤1.0s | 1.16s | 超标 |
| 外部依赖失败 | 不阻止进入 | 未验证 | 待验证 |

时间点：跳过 2.1s、门景首帧 2.9s、进入 5.7s、初始化完成 8.7s；热缓存 1.9s / 2.4s / 5.2s / 门庭 6.4s。

## 传输构成与主要瓶颈

| 类别 | 请求 | 传输 |
| --- | ---: | ---: |
| JS | 6 | 262KB |
| CSS | 4 | 19KB |
| 字体 | 3 | 14.6MB（6.3 + 4.8 + 3.5，约占 95%） |
| 图片 | 47 | 418KB |
| 视频 | 1 | 382KB |

- 3 个 TTF 字体是最大问题，只有 1 个设置了 `font-display`。
- `gateEmbed` 585KB（压缩 151KB），`index` 223KB（压缩 71KB）。
- `shore-background.png` 1.5MB、`deep-forest-moss.png` 1.4MB 未转码。
- 4 个跨子域阻塞资源；`huiguan.iridescently.xyz/avatar-cropper.css|js` 返回 404。
- 会馆首页 HTML 217,685B、门景脚本 607,178B、`homepage.js` 19,079B；公网首次会馆曾达 15.52s，门景直连 0.87s。

启动阶段按依赖划分：

| 阶段 | 内容 |
| --- | --- |
| P0 | HTML、入口 JS、同源关键 CSS |
| P1 | 门景运行时、场景数据 |
| P2 | 资料 API（与 P1 并行） |
| P3 | 初始化字体、头像、种族 |
| P4 | 门庭清单与模块 chunk |

## 已实施的窄修复（2026-10-16/17）

- head 中预加载与后续相同的门景/资源 URL，避免重复请求。
- 执行顺序固定为 intro → gate-scene → `homepage.js` → 导航/chrome/内容；导航不再先于门景阻塞。
- `ready()` 改为幂等；`#homeBoot` 由它移除。
- 门景 fallback 先绑定 `loadeddata`/`error` 再 `load()`，最多等 8s；版本号 `20261016-1`。
- 2026-10-17 smoke：导航延后 12s 时，650ms 隐藏、12,601ms 插入导航、12,764ms `DOMContentLoaded`；强制 fallback 且视频延后 15s 时，289ms 出现 fallback、8,292ms 隐藏遮罩。

这些修复只缩短了被阻塞的路径，没有解决字体和字节数问题。

## 测量 harness

`node tools/ops/run-ops.mjs perf/zszm-startup.mjs [--dist|--build|--url] [--runs 3] [--block-cross-origin] [--compare] [--diff]`

- 报告 schema `zszm-startup/v1`，指标包括 `firstGateFrame`、`jsBeforeFrame`、`crossOriginBlocking`、`onboardingBytes`、`warmHallEnter`。
- 退出码：0 通过、1 超预算、2 无法测量。
- 报告写入 Operations archive 的 `perf/<日期>/`；本机结果不进 Git。
- 用 `--block-cross-origin` 验证外部资源失败不会阻止进入。

## 待办（按收益排序）

1. **字体**：转 woff2、`font-display: swap`、按字符集子集化。先确认字体许可，再决定是否自托管。
2. **跨子域**：把头像裁剪等关键 CSS/JS 收回同源，修掉 404；不能收回的移出关键路径。
3. **门景拆分**：`gateEmbed` 拆成运行时与场景数据，预计算首帧所需数据，去掉首帧前的非必要模块。
4. **图片**：`shore-background`、`deep-forest-moss` 转 AVIF/WebP 并提供多宽度；门景视频与首图不要竞争带宽。
5. **预取**：模式 chunk 在 hover/可见时预取，不在首帧前加载。
6. 每次改动后用 harness 重跑同样的 5 个指标，报告与提交一起记录。

验收顺序：先让首帧前 JS 和跨子域阻塞达标，再压初始化总传输，最后优化热缓存门庭；任何优化都不能让外部资源失败阻塞进入。
