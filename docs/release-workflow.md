# Source, build candidates and releases

Batch 6 uses `services/platform/storage_paths.py` and `services/platform/runtime-paths.cjs` as one storage contract. `IRIDESCENTLY_PROJECT_ROOT` selects source code only; it never selects user databases, uploads or deployed output. `IRIDESCENTLY_STORAGE_ROOT` selects an external parent, with separate `development`, `staging`, `production` and `test` environments. Test mode requires an explicit temporary storage parent.

Each environment has sibling `data`, `assets`, `cache`, `releases` and `backups` roots. Explicit `IRIDESCENTLY_DATA_ROOT`, `IRIDESCENTLY_ASSETS_ROOT`, `IRIDESCENTLY_CACHE_ROOT`, `IRIDESCENTLY_RELEASE_ROOT` and `IRIDESCENTLY_BACKUP_ROOT` overrides must remain outside source and must not overlap each other. Service startup requires the verified storage readiness marker; a new empty production data directory does not become a healthy new installation.

| Command | Output below the selected environment release root |
| --- | --- |
| `npm run build:homepage` | `candidate/homepage` |
| `npm run build:cards` | `candidate/cards` |
| `npm run build:world-map` | `candidate/world-map` |
| `npm run build:modules` | `candidate/modules` |
| `npm run build:release` | modules and homepage candidates |
| `npm run build:site` | committed source snapshot in `candidate/site` |

Build implementations live in the Git repository under `tools/build/`, `tools/release/` and `apps/www/scripts/`. The external Operations build entry points load these versioned scripts from the selected checkout (see `docs/repository-layout.md` for the paths they must use). Building does not require old local production directories or already deployed modules. Cards' optional historical nested copies of management/ecology are no longer copied from deployed output; these modules are built independently.

The homepage consumes originals from `assets/source/罗小黑战记数据库/罗小黑节气贺图（gallery素材）`, or explicit `GALLERY_DIR`. WebP previews are generated under `cache/homepage/gallery-previews`. Only previews enter the public homepage candidate; originals remain behind the authenticated original-image API. Builds may use temporary fixture originals without any production database. The optional Slay image input is declared in `tools/build/module-assets.json` or `IRIDESCENTLY_SLAY_IMAGES_DIR`; missing configured assets fail explicitly.

`build:site` exports Git HEAD for `apps`, `services` and `packages`. It excludes dependencies, generated modules/homepage output, gallery-engine, uploads/store, databases/SQLite sidecars, character/save data, environment secrets and logs. An uncommitted Python edit is not silently copied into the exported snapshot. Generated gate code is then built from the selected checkout, so `sourceDirty` still records whether that checkout has uncommitted changes. Release acceptance requires a final clean committed rebuild.

Every candidate manifest records the repository URL without credentials, branch, source commit, dirty state, build command, Node/platform information, time and SHA-256 of every output file. Homepage also records its external source asset file count and a deterministic combined SHA-256. `verifyCandidate()` rejects changed file sets and changed bytes. Caller metadata cannot replace the source commit or hashes.

Building and recording a manifest do not activate a release. A deployment controller must select an immutable version from this external release root and pass the same external storage environment to all services. Replacing code, checkout or release pointers cannot replace persistent data. A code rollback selects older code and retains the current data roots; schema compatibility must be checked before activation. Production publishing, service restarts and traffic changes remain separate operational actions.

For a local release, build `site`, `modules` and `homepage` from the same clean commit, then run `npm run release:seal`. The publisher verifies all candidates, copies source to `releases/store/<id>/site`, overlays modules/homepage, verifies copied bytes, and records a complete `manifest.json` beside the site directory. It then atomically updates `releases/channels/<environment>.json` with `current`, `previous`, a relative `site` path and the manifest SHA-256. It never renames an existing release or writes persistent data. A channel lock prevents concurrent activations; an orphan lock after interruption requires inspection before retrying.

`npm run release:rollback -- <release-id>` verifies the stored file set and hashes, then selects that existing release by updating only the channel. The local launcher reads the channel and starts services separately; sealing/rollback do not restart services. The former partial `publish:*` commands, which overwrote source-tree output, were removed; build the three candidates and seal one complete release instead. The external Operations `publish-release.mjs` delegates to this same local implementation.

The historical v2 pointer-switch proposal is archived at [release-architecture-v2-20261017.md](archive/release-architecture-v2-20261017.md); its old `.releases` paths and source-root data contract are superseded by this storage contract. This Batch does not modify Hong Kong production routing or run a live domain migration.

## Local runtime

`python tools/runtime/local-runtime.py start` verifies storage readiness, the environment channel, the release ID format and the stored manifest hashes, then starts only loopback services from `releases/store/<id>/site`: portal 8080, Cards OAuth 5174, card balance 5178, Juling 5177 and Spirit 4173. Children receive the same storage environment, so each one re-checks readiness itself. It refuses occupied ports, partial runtimes and a running older release; `status` and `stop` act only on processes it recorded. It never starts tunnels, changes DNS or contacts Hong Kong. A production-environment portal accepts only approved hosts with a loopback `X-Forwarded-Proto: https`, so local checks send those headers, for example `curl -H "Host: zszm.iridescently.cn" -H "X-Forwarded-Proto: https" http://127.0.0.1:8080/api/sso-user`.

Checks: `node tools/release/test-release-artifacts.mjs` verifies external test isolation, commit tracing and tamper rejection. `python services/platform/tests/test_source_export.py -v` proves snapshot export uses committed code and excludes fixture secrets/data.

`node tools/release/test-publish-release.mjs` verifies clean-candidate enforcement, immutable assembly, current/previous pointer rollback, tamper rejection and preservation of external fixture data.

## 统一更新入口

本地源码和公开静态资产共用一个入口：`npm run update`。资源范围见 [assets.md](assets.md)。

| 命令 | 作用 |
| --- | --- |
| `npm run update:status` | 只读状态 |
| `npm run update:check` | 完整 dry-run |
| `npm run update:code` | 检查、构建、测试，按明确文件清单提交，安全门通过后等待推送确认 |
| `npm run update:assets` | 检查资产同步 |

`npm run update` 按代码再资产的顺序编排。所有命令都没有 watcher/daemon，不会因为保存文件而发布。顺序：

1. 确认分支和工作区干净，读取当前提交。
2. 运行 `npm run build:modules` 与 `npm run test:portal`；失败即停止。构建只写 `.releases/candidate/`，不更新运行目录。
3. 对 outgoing Git 历史扫描环境文件、密钥、数据库、备份和会话附件路径；有风险就禁止推送。
4. 生成 Gallery manifest：相对对象键、大小、SHA-256、MIME。
5. 检查 Wrangler/R2；不可用就停止，不执行远程操作。
6. R2 同步先显示 NEW、CHANGED、UNCHANGED、REMOTE_ONLY、文件数和总字节，等待人工确认；只复制 NEW/CHANGED，保留 REMOTE_ONLY，不删除本地素材或远端对象。
7. 验证 Pilot 对象和 CDN URL 后再规划其余对象。Custom domain/DNS、订阅和远程删除不属于自动步骤。

只有执行更新的命令写 `.updates/<timestamp>.json`（分支、前后提交、构建、测试、推送状态、manifest、上传/替换/跳过项、警告），不写 token；报告留在本机，不进 Git。`update:status` 和 `update:check` 不创建报告，也不改文件或远端。

在独立 worktree 中，根目录的外部素材不随 Git 检出；构建或清单前用 `GALLERY_DIR` 指向本机 Gallery 原图。截至 2026-10-10 的整合状态：清单支持本地生成与 `--check`；远端差异和同步仍未实现，`update:assets` 阻止上传；`update:code` 只接受脚本内的明确文件清单，推送需人工确认；Wrangler 依赖未在主目录安装。

## 发布模型

发布使用不可变版本和指针切换，不重命名正在运行的目录：

- `releases/store/<component>/<release-id>/` 保存封存版本，`releases/channels/<environment>.json` 保存 `current` / `previous` / `site` / manifest SHA-256。
- release-id 为 `<UTC yyyymmddHHMMss>-<sourceHead7>-<manifestHash8>`，manifest 记录 component、sourceHead、sourceDirty、builtAt、files、provides、requires、services。
- 流程是 build → seal → plan → switch → restart → verify → gc（每组件保留 5 个版本）。切换只改指针，不写持久数据；回滚选择旧版本并保留当前 data/assets。
- 运行数据的根目录独立于版本目录；`IRIDESCENTLY_PROJECT_ROOT` 只选源码，持久数据由 `IRIDESCENTLY_STORAGE_ROOT` 的环境根决定。
- 旧发布通过重命名 `production/site` 切换；`website-manager.py` 把 portal 和 zszm-oauth 的 cwd 放进该树，停一个服务时另一个仍持有目录句柄，Windows 报 `EPERM`/`-4048`。v2 阶段 0 已复现：两个都运行时 13 次 EPERM，只停一个仍失败，两个都停才成功。

发布前仍要单独确认：生产发布、服务重启和流量切换是三个独立操作；香港生产路由和 DNS 不在本流程内。历史 EPERM 证据和未决事项见归档的 [v2 提案](archive/release-architecture-v2-20261017.md)。
