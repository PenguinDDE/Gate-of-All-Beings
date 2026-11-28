# 会馆账户登录排查（错误码对照）

玩家看到的每条登录失败提示都带一个错误码。先按错误码定位是哪一段坏了，再看对应的日志。
整条链路：

```
游戏(Windows/Android) ──打开浏览器──▶ LAB 开始页 /account/native/start   [S-*]
        ▲                                   │
        │                                   ▼
        │                     会馆授权页 /api/lab-auth/direct/approve   [H-*]
        │                      （未登录 → 同页登录/注册 → 自动回来）
        │                                   │
        │                                   ▼
        │                     LAB 回调页 /account/direct/callback       [C-*]
        │                                   │
        └──── 127.0.0.1 回环 / Android App Link ◀──┘                   [A-LOOP / A-LINK]
游戏 ──▶ LAB /api/account/native/redeem（可重试）                        [A-*]
下次打开 ──▶ LAB /api/account/native/resume（常驻登录）                  [A-DEV]
```

## 游戏内（A-）

| 错误码 | 含义 | 处理 |
| --- | --- | --- |
| A-NET | 游戏连不上 LAB（`pc-lab`）或兑换多次超时 | 玩家网络 / Cloudflare Tunnel / LAB 主机是否在线（`Status-LAB.cmd`） |
| A-OFF | LAB 未开启原生免码登录（`account_direct_native_enabled`） | 检查 `lab.config.json` |
| A-BROWSER | 系统无法打开浏览器或本机回环端口 | 让玩家用「复制登录链接」手动打开；检查安全软件拦截 127.0.0.1 |
| A-TIMEOUT | 15 分钟内没在浏览器完成 | 重新登录 |
| A-410 | 回传码超过 45 秒才交给游戏 / LAB 在此期间重启 | 重新登录即可；频繁出现查 LAB 重启记录 |
| A-403 | PKCE 不符或会馆在授权后撤销了准入 | 查会馆后台该账户 LAB 准入 |
| A-503 / A-502 / A-504 / A-409 | LAB 连不上会馆（已自动重试 4 次） | 查 LAB 日志 `lab.account`：`account_unavailable`；查香港会馆与跨境网络 |
| A-COOKIE | 兑换成功但响应里没有会话 cookie | 查 Tunnel / 代理是否剥掉 `Set-Cookie` |
| A-DEV | 常驻登录被会馆拒绝：改过密码、账户级退出、移除邮箱、关闭准入、超过 30 天未用或设备超过 5 台 | 正常现象，重新授权一次 |
| A-LOOP | 浏览器回到了游戏，但回环请求不合法 | 游戏已关闭或重开过；重新登录 |
| A-LINK | Android 浏览器没把链接交给 App | 系统设置里允许 App 打开 `pc-lab.iridescently.cn`；不要在微信/QQ 内置浏览器里授权 |

## 浏览器页（S- / H- / C- / W-）

| 错误码 | 页面 | 含义 |
| --- | --- | --- |
| S-400 | LAB 开始页 | 链接参数坏了（被复制截断、或开始页被刷新过） |
| S-429 / C-429 / W-429 | LAB | 同时登录的人过多（`MAX_PENDING` 或上游并发 8） |
| S-503 / C-503 / W-503 | LAB | LAB 调会馆 `direct/start`、`direct/redeem` 失败 |
| H-400 | 会馆授权页 | `request_id` 缺失或格式错 |
| H-403 | 会馆授权页 | 账户没有 LAB 准入，或条款未同意 / 账户不可用 |
| H-410 | 会馆授权页 | 授权请求已用过或超过 10 分钟 |
| H-ORIGIN / H-CSRF | 会馆授权页 | 表单来源或 CSRF 不符（多见于开了两个授权页） |
| C-403 | LAB 回调页 | 回调交易已用过 / 过期 / 浏览器丢了 `__Host-zszm_lab_flow` cookie（换了浏览器或无痕窗口） |
| C-409 | LAB 回调页 | 恢复旧档冲突，不自动合并 |
| C-ARGS / C-NET | LAB 回调页 | 回调参数缺失 / 网络失败 |

## 以后再遇到类似问题怎么做

1. **先要错误码。** 玩家说"授权了进不去"时，让对方截图带错误码的提示。没有错误码的失败提示视为缺陷，按仓库规则开 issue 补上。
2. **按链路分段。** 错误码前缀就是坏掉的那一段：A 游戏↔LAB，S/C/W LAB 页面，H 会馆。
3. **看日志。** LAB：`lab.account` 记录 `transfer_expired`、`authorization_denied`、`account_unavailable`、`device_revoked`（只记原因，不记凭证）。会馆：`/api/lab-auth/` 的 4xx/5xx。
4. **新增失败分支时**，同时：给它一个错误码、在本表登记、在测试里断言状态码。
5. **改时长、端点或凭证** 时更新 `docs/development/LAB_ACCOUNT_BROKER.md` 并注意部署顺序（先 LAB 后会馆）。
