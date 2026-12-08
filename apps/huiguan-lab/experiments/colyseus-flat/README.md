# LAB 平地联机：Colyseus 隔离验证
这不是现有联机网关的替代品，也不会随 LAB 启动或导出。只绑定 IPv4 回环 127.0.0.1，不接测试码、统一账户、排队、真实角色、存档、R4、Tunnel 或管理台，不改原有 WebSocket JSON 协议。房间只接受虚构角色的方向输入，服务端算步长并限制输入间隔和边界，增量同步给同房客户端；这不等于完整防作弊。

## 运行（Node.js 22+）
在本目录运行 npm ci，再运行 npm test。测试启动临时本机端口，不访问线上服务；验证两端加入同房、移动同步、拒绝无效方向、断线后保留原房间与会话及位置、重连后继续移动、主动离开移除角色。npm start 可手动启动 127.0.0.1:25670 的试验房间。退出 Ctrl+C。没有文件存档和外网入口。

## 是否接进 LAB
- 可以先做独立的公共平地候选，或单独小游戏房间；暂不替换已有 FastAPI 权威 Hub，也不同时让两个服务控制同一个角色。主工程当前 Godot WebSocketPeer 说的是 LAB 自有 JSON 协议，不直接兼容 Colyseus 协议。
- 真正接入前，账户、房间准入、外部端只进平地的限制仍由现入口执行。若做桥接，应由服务端签发短效、一次性、绑定用户与房间的凭证；不把生产会话、OC 或私有空间授权交给试验房间。先对照现有重连/排队/权限行为，再决定迁移否。
- 官方 Godot GDExtension 处于 beta，文档列出 Windows / Android / Web，Web 要开启 Extensions Support。需要分别验证 Windows 导出、Android 真机、浏览器导出与实际代理路径；目前只跑过 Windows 的 Godot 4.7.2 回环场景，不代表 Windows 导出包、Android 或 Web 已通过。
- Redis 与负载均衡不是容量保证，不能用上游宣传的并发数替代 LAB 压测。默认仍用现有联机。不部署、不换生产地址。

上游：https://github.com/colyseus/colyseus （MIT）；Godot SDK：https://docs.colyseus.io/getting-started/godot 。
## Windows Godot 回环（可选）
1. 使用 GitHub 官方 [Godot SDK 0.18.7](https://github.com/colyseus/native-sdk/releases/tag/godot-v0.18.7)，把压缩包的 addons 放在本目录的 godot/ 下。本 PR 不含 SDK 二进制。该发行包 SHA-256：e7a0ecab03084c98033de55dfd03abb8336e02d0284af32025e53e6946f9510d。
2. 保持 npm start 运行，再使用 Godot 4.7.2 在 godot/ 中导入并运行；命令行可用 godot --headless --editor --path godot --import，再执行 godot --headless --path godot。
3. 成功时打印 COLYSEUS_GODOT_LOOPBACK=true。两个独立的 SDK 客户端从同一个 Godot 进程进同一房间，验证服务器同步坐标及主动退出的清理。断线自动重连是在 Node SDK 测试中验证的，不等于已经验证 Godot 导出包的断线恢复。