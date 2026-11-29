# 页面、源码与验收位置

共 39 个网站入口，末尾附本地辅助目录。表中的序号对应交接包整页图的文件名前缀。哈希页签由 [GameApp](../../../apps/cards/src/game/GameApp.tsx) 调度；相同模块的嵌入入口与独立入口要分别验收。

## 门庭与旅途

| 图号与页面 | 页面入口 | 本仓库接手位置 | 核对事项 |
| --- | --- | --- | --- |
| 01 · 门庭大厅 | [zszm.iridescently.cn/#home](https://zszm.iridescently.cn/#home) | [`apps/cards/src/game/ModeHall.tsx`](../../../apps/cards/src/game/ModeHall.tsx) | 主入口沿用山门插画。其余入口的图像与文字分开排，说明和操作使用同一组墨色。 |
| 02 · 众生之门开场 | [zszm.iridescently.cn/](https://zszm.iridescently.cn/) | [`apps/cards/src/gate/EntryGate.tsx`](../../../apps/cards/src/gate/EntryGate.tsx) | 原开场动画下方是进入按钮与可拖动的分格进度。点左上角原标志可看题名和署名。 |
| 03 · 众生牌录 | [zszm.iridescently.cn/#journal](https://zszm.iridescently.cn/#journal) | [`apps/cards/src/journal/JournalApp.tsx`](../../../apps/cards/src/journal/JournalApp.tsx) | 同行者名册的排班、封灵操作共用列宽，见闻日期与地点状态也随各栏内容排齐。 |
| 04 · 会馆日常 | [zszm.iridescently.cn/#hall](https://zszm.iridescently.cn/#hall) | [`apps/cards/src/game/GameApp.tsx`](../../../apps/cards/src/game/GameApp.tsx) | 先看当日安排和资源，再逐行给同行者分工。场景、扩建及出发入口各占一处。 |
| 05 · 灵卡图鉴 | [zszm.iridescently.cn/#collection](https://zszm.iridescently.cn/#collection) | [`apps/cards/src/game/CardCollection.tsx`](../../../apps/cards/src/game/CardCollection.tsx) | 搜索和筛选放在目录前，配置详情可展开。点卡牌后，关闭按钮始终在弹窗顶端。 |
| 06 · 万灵志 | [zszm.iridescently.cn/#world](https://zszm.iridescently.cn/#world) | [`apps/cards/src/game/WorldGuide.tsx`](../../../apps/cards/src/game/WorldGuide.tsx) | 同一条目的分类紧跟题名，正文、归属和出处依次往下读。 |
| 07 · 共同旅途 | [zszm.iridescently.cn/#journey](https://zszm.iridescently.cn/#journey) | [`apps/cards/src/game/UnifiedJourney.tsx`](../../../apps/cards/src/game/UnifiedJourney.tsx) | 旅途词条按名称和释文对齐。 |
| 08 · 雾隐浅滩 | [zszm.iridescently.cn/#shore](https://zszm.iridescently.cn/#shore) | [`apps/cards/src/game/ShoreMode.tsx`](../../../apps/cards/src/game/ShoreMode.tsx) | 海滩作业保留原游戏画面，沿同一行读取资源、时间和当前状态。 |
| 09 · 据点经营页签 | [zszm.iridescently.cn/#management](https://zszm.iridescently.cn/#management) | [`apps/cards/src/game/ManagementPanel.tsx`](../../../apps/cards/src/game/ManagementPanel.tsx) | 棋盘有清楚的外缘。点名册里的居民，六项资料和五项需求在姓名下方占整行。 |
| 10 · 灵境生态页签 | [zszm.iridescently.cn/#ecosystem](https://zszm.iridescently.cn/#ecosystem) | [`apps/cards/src/game/WorldGuide.tsx`](../../../apps/cards/src/game/WorldGuide.tsx) | 生态页签保留嵌入画面和独立编辑器入口。窄屏可进入各操作区。 |

## 游戏模块

| 图号与页面 | 页面入口 | 本仓库接手位置 | 核对事项 |
| --- | --- | --- | --- |
| 11 · 灵境会馆 · 经营棋盘 | [zszm.iridescently.cn/app/modules/management/](https://zszm.iridescently.cn/app/modules/management/) | [`apps/management/index.html`](../../../apps/management/index.html) | 棋盘和两侧工具各有边界，点选居民后在原列表展开完整资料。 |
| 12 · 灵境生态 · 生灵编辑器 | [zszm.iridescently.cn/app/modules/ecology/](https://zszm.iridescently.cn/app/modules/ecology/) | [`apps/ecology/index.html`](../../../apps/ecology/index.html) | 采集入口单列，存档和其他操作成对排列。 |
| 13 · 聚灵 | [zszm.iridescently.cn/app/modules/juling/](https://zszm.iridescently.cn/app/modules/juling/) | [`apps/juling/public/index.html`](../../../apps/juling/public/index.html) | 聚灵游戏保留原画、玩法与操作反馈，覆盖层文字与场景有清楚反差。 |
| 14 · 重生之门 | [zszm.iridescently.cn/app/modules/slay/](https://zszm.iridescently.cn/app/modules/slay/) | [`apps/slay/public/index.html`](../../../apps/slay/public/index.html) | 保留原卡面、说明、选项和战斗反馈，检查弹层与键盘操作。 |
| 15 · 林间灵域 · 灵体互动 | [zszm.iridescently.cn/app/modules/softie/](https://zszm.iridescently.cn/app/modules/softie/) | [`apps/softie/src/games/spirit-playground/view.js`](../../../apps/softie/src/games/spirit-playground/view.js) | 林间场景使用浏览器的 WebGPU 后端实拍。场景操作和切服入口分开放置；本地快照不能连接多人房间。 |
| 16 · 入世寻灵 · 创建灵体 | [spirit.iridescently.cn/app/modules/softie/games/spirit-playground/create?room=forest](https://spirit.iridescently.cn/app/modules/softie/games/spirit-playground/create?room=forest) | [`apps/softie/src/games/spirit-playground/view.js`](../../../apps/softie/src/games/spirit-playground/view.js) | 左侧为实时灵体，右侧将形态、昵称与相应输入框对齐。拖动大小滑杆可看到预览变化。 |
| 17 · 罗小黑世界地图 | [zszm.iridescently.cn/app/modules/world-map/](https://zszm.iridescently.cn/app/modules/world-map/) | [`apps/world-map/src/main.ts`](../../../apps/world-map/src/main.ts) | 地点索引、原地图与地志各占一处。地点名加大，坐标与释文分开。 |
| 18 · AEON | [zszm.iridescently.cn/app/modules/aeon/](https://zszm.iridescently.cn/app/modules/aeon/) | [`apps/aeon/index.html`](../../../apps/aeon/index.html) | AEON 保留原游戏的舞台、状态与控制，核对独立模块入口。 |
| 19 · 省省 · 海滩射击 | [zszm.iridescently.cn/playtest/shengsheng-shoot/](https://zszm.iridescently.cn/playtest/shengsheng-shoot/) | [`apps/www/playtest/shengsheng-shoot/index.html`](../../../apps/www/playtest/shengsheng-shoot/index.html) | 游戏画面与计分读数各有位置，核对试玩入口和控制反馈。 |
| 20 · 众生排行榜 | [zszm.iridescently.cn/shared/shared-ui/leaderboard/index.html](https://zszm.iridescently.cn/shared/shared-ui/leaderboard/index.html) | [`packages/shared-ui/leaderboard/index.html`](../../../packages/shared-ui/leaderboard/index.html) | 榜名、得分与任务说明分开阅读。左右键可以切榜。 |

## 会馆与画廊

| 图号与页面 | 页面入口 | 本仓库接手位置 | 核对事项 |
| --- | --- | --- | --- |
| 21 · 西木会馆档案室 | [huiguan.iridescently.cn/](https://huiguan.iridescently.cn/) | [`apps/huiguan/index.html`](../../../apps/huiguan/index.html) | 目录的三栏位置固定。点击进入单一栏目，人设登记可在填写表单和已登记名册之间切换。 |
| 22 · 官方角色档案 | [huiguan.iridescently.cn/gallery.html](https://huiguan.iridescently.cn/gallery.html) | [`apps/huiguan/gallery.html`](../../../apps/huiguan/gallery.html) | 同册人物按一致的肖像尺寸排列。主副册与筛选选中态使用同一种印泥色。 |
| 23 · 同人画廊 | [huiguan.iridescently.cn/fan.html](https://huiguan.iridescently.cn/fan.html) | [`apps/huiguan/fan.html`](../../../apps/huiguan/fan.html) | 桌面并排展出三幅作品。图像居中完整显示，作品名、作者和反馈位于图下。 |
| 24 · 官方角色同人画廊 | [huiguan.iridescently.cn/works.html](https://huiguan.iridescently.cn/works.html) | [`apps/huiguan/works.html`](../../../apps/huiguan/works.html) | 与角色档案使用同册页签和题名。 |
| 25 · 角色作品册与投稿 | [huiguan.iridescently.cn/works.html?cid=1](https://huiguan.iridescently.cn/works.html?cid=1) | [`apps/huiguan/works.html`](../../../apps/huiguan/works.html) | 作品册沿用图下签与三栏展陈，保留每一幅原作的比例。 |
| 26 · 罗小黑表情包收录 | [huiguan.iridescently.cn/stickers.html](https://huiguan.iridescently.cn/stickers.html) | [`apps/huiguan/stickers.html`](../../../apps/huiguan/stickers.html) | 原快照有 70 条表情记录，可显示其中 28 张缩略图。 |
| 27 · 人物关系图 | [huiguan.iridescently.cn/relation.html](https://huiguan.iridescently.cn/relation.html) | [`apps/huiguan/relation.html`](../../../apps/huiguan/relation.html) | 关系图保留人物、连接及原有图上操作，窄屏保留绘图区。 |
| 28 · 罗小黑 · 角色资料 | [huiguan.iridescently.cn/char.html?id=1](https://huiguan.iridescently.cn/char.html?id=1) | [`apps/huiguan/char.html`](../../../apps/huiguan/char.html) | 恢复上一版档案的主副图、分栏题头和紧凑资料表，沿用现有纸色、图版底色与文字色。 |
| 29 · 配色海报 | [huiguan.iridescently.cn/haibao/](https://huiguan.iridescently.cn/haibao/) | [`apps/huiguan/haibao/index.html`](../../../apps/huiguan/haibao/index.html) | 配色海报保留原画、配色数据及现有操作，色样按原值呈现。 |
| 30 · 会馆信息 | [huiguan.iridescently.cn/info.html](https://huiguan.iridescently.cn/info.html) | [`apps/huiguan/info.html`](../../../apps/huiguan/info.html) | 会馆信息按名称、数字和释文阅读，保留信息来源和相关入口。 |
| 31 · 个人账户 | [huiguan.iridescently.cn/account.html](https://huiguan.iridescently.cn/account.html) | [`apps/huiguan/account.html`](../../../apps/huiguan/account.html) | 游客账户页保留身份提示、返回和登录入口。登录后状态在业务环境补验。 |
| 32 · 账户安全 | [huiguan.iridescently.cn/security.html](https://huiguan.iridescently.cn/security.html) | [`apps/huiguan/security.html`](../../../apps/huiguan/security.html) | 游客状态直接使用页面底色；用键盘进入找回密码并返回。 |

## 关联站点

| 图号与页面 | 页面入口 | 本仓库接手位置 | 核对事项 |
| --- | --- | --- | --- |
| 33 · 节气画廊 | [iridescently.cn/homepage.html](https://iridescently.cn/homepage.html) | [`apps/www/homepage.html`](../../../apps/www/homepage.html) | 沿用节气作品的图像和时令色彩，作品说明与原作相邻。 |
| 34 · 虹之间 · 佳霖设定 | [oc.iridescently.cn/](https://oc.iridescently.cn/) | [`apps/oc/index.html`](../../../apps/oc/index.html) | 角色设定以墨紫和暖白排版，放映区保留原模型。表格同一行的信息靠近排列。 |
| 35 · 连接与鸣谢 | [iridescently.cn/connections.html](https://iridescently.cn/connections.html) | [`apps/www/connections.html`](../../../apps/www/connections.html) | 项目时间线保留横向滑动。日期、事件名称和说明各占一层，移动到下一条仍沿用同一顺序。 |

## 规范与目录

| 图号与页面 | 页面入口 | 本仓库接手位置 | 核对事项 |
| --- | --- | --- | --- |
| 36 · 会馆素材库 | [huiguan.iridescently.cn/design-system/assets-library.html](https://huiguan.iridescently.cn/design-system/assets-library.html) | [`apps/huiguan/design-system/assets-library.html`](../../../apps/huiguan/design-system/assets-library.html) | 人物素材仍按原目录打开。种族头像支持用方向键浏览。 |
| 37 · 站点设计系统 | [huiguan.iridescently.cn/design-system/index.html](https://huiguan.iridescently.cn/design-system/index.html) | [`apps/huiguan/design-system/index.html`](../../../apps/huiguan/design-system/index.html) | 正式改造优先复用现有设计变量与组件，并保留规范、组件和素材之间的导航。 |
| 38 · 游戏界面组件库 | [huiguan.iridescently.cn/design-system/components.html](https://huiguan.iridescently.cn/design-system/components.html) | [`apps/huiguan/design-system/components.html`](../../../apps/huiguan/design-system/components.html) | 保留组件名称、演示、交互状态和复制用法，逐项检查键盘与焦点。 |
| 39 · 中国古色 · 五行色库 | [huiguan.iridescently.cn/design-system/colors.html](https://huiguan.iridescently.cn/design-system/colors.html) | [`apps/huiguan/design-system/colors.html`](../../../apps/huiguan/design-system/colors.html) | 色票保留原始色值。点选色票，或用方向键挑选后按 Enter 或空格复制。 |
| 40 · 本地主要页面目录 | 交接包本地索引 | 随包的预览目录 | 本地辅助目录，可打开已收录的游戏、资料和关联站点。 |
