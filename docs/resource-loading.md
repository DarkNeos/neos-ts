# 首次加载资源与 HTTP Range 下载

2026-09-30 使用全新 Chrome 会话加载当前生产构建。中文首页固定资源首次传输约 **10.8 MB**，包含 gzip 压缩后的程序和字体。下文使用十进制单位，1 MB = 1,000,000 字节。

## 当前启动流程

首页载入后即可登录或进入大厅。卡库、禁限表和卡片文案在后台加载，入房仍须等待初始化成功。正式卡库与超先行版本检查并行下载，只有超先行卡库和分类列表依赖该版本。生产构建的程序、样式和 SQLite WASM 从网页所在站点加载。详见[首次访问设计和验证](first-load.md)。

在 `neos.config.json` 和 `neos.config.prod.json` 中分别设置 `resourceMirrors`。键和值均为 HTTPS 源地址（含端口，以 `/` 结尾）。只替换匹配的源，保留路径和查询参数。设为 `{}` 可关闭换源。未列出的地址、相对地址和携带用户信息的地址始终使用原地址。

公开卡库和配置的主地址使用 `cdn02.moecube.com:444`。主请求失败或等待响应头达到超时时间的一半（最多 8 秒）时，尝试 `cdncf.moecube.com` 上的相同路径，版本参数和缓存键保持不变。配置和整包下载保留仍在等待的主请求，任一下载成功后取消另一个。两个请求共用原有超时预算，版本检查等待响应头 2.5 秒后尝试镜像，总时限仍为 5 秒。分段下载仍为每段最多三次，备用源占用其中一次。可安全切换来源时，前两次请求都受响应头等待上限约束。若备用源迟迟不返回响应头，第三次回到原地址并保留完整的请求时限。分段位置或字节数有误时丢弃该段。有安全备用源时，先向备用源请求同一段，仍失败则回到原地址。没有安全备用源时，分段错误会立即终止下载。已收到部分分段时，只有能核对强 ETag 的请求才允许换源，仍需通过原有的全部分段校验。自定义地址和回放脚本不参与换源。

## 资源清单

| 资源                                                             |           文件大小 | 首次传输量约值 | 加载时机           |
| ---------------------------------------------------------------- | -----------------: | -------------: | ------------------ |
| 正式卡库 `ygopro-database/zh-CN/cards.cdb`                       |     8,087,552 字节 |        8.09 MB | 应用初始化         |
| 先行卡库 `ygopro-super-pre/data/test-release.cdb`                |        69,632 字节 |        0.07 MB | 应用初始化         |
| SQLite `neos-assets/sql-wasm.wasm`                               |       613,426 字节 |        0.61 MB | 应用初始化         |
| 正式环境禁限表 `ygopro-database/zh-CN/lflist.conf`               |       676,679 字节 |        0.68 MB | 应用初始化         |
| 408 环境禁限表 `cn-database/env408-zh-CN/expansions/lflist.conf` |       138,931 字节 |        0.14 MB | 应用初始化         |
| 卡片文案 `ygopro-database/zh-CN/strings.conf`                    |        47,685 字节 |        0.05 MB | 应用初始化         |
| 先行配置 `ygopro-super-pre/data/test-release-v2.json`            |        88,512 字节 |  0.02 MB，gzip | 应用初始化         |
| 入口及首页 JavaScript、CSS                                       |         约 2.69 MB |  0.72 MB，gzip | 页面及首页模块加载 |
| 首页图片、背景纹理、Logo、favicon                                |         约 0.36 MB |        0.36 MB | 页面渲染           |
| 外部字体 CSS、Electrolize 字体、阿里图标脚本                     | 随字体服务响应变化 |        0.06 MB | 页面样式与图标加载 |

卡库和配置来自 `neos.config.prod.json` 中的公共 CDN，文件大小读取自公开资源响应头。真实 Range 请求和首次传输量通过本地 `vite preview` 的生产构建核实，未部署线上。传输量为浏览器网络统计近似值，不是浏览器内存占用。

首页图片包括 `neos-main.webp`、`neos-main-bg.webp`、`neos-logo.svg`、`noise-light.webp` 和 favicon。卡组编辑、匹配、决斗等页面的独立模块在进入对应页面时加载。部分卡组编辑代码仍包含在入口文件中。

首页还会请求公共卡组列表；登录状态下可能加载用户头像等资源，大小随返回数据变化，不计入固定资源合计。字体文件按实际使用的字形加载，进入其他页面时可能增加。

卡图通过 `getCardImgUrl` 按显示需要逐张加载。音乐和音效默认关闭；开启后按播放需要加载，并缓存到 IndexedDB。首次加载不会下载整个卡图库、全部卡盒图片或全部音频。预设卡组已经编入程序，初始化时从 IndexedDB 读取或保存。

## 超先行卡库更新

页面启动后，使用本地配置中的固定 CDN，先请求超先行资源的 `version.txt`。卡库 `test-release.cdb` 和分类列表 `test-release-v2.json` 使用同一版本号；下载地址附加 `v` 参数，分类列表通过 `cache: no-cache` 重新验证 HTTP 缓存。两份卡库需要下载时使用 `cache: no-store`，避免 WebKit 在重试时复用不同版本的分段。这样新增卡片的资料和超先行分类都能更新。

完整卡库保存在 IndexedDB 中，缓存有效期为 24 小时。超先行版本变化时立即重新下载，不等待缓存过期；升级前没有版本号的缓存也会更新。相同版本且未过期时复用缓存，正式卡库仍沿用原有的 24 小时缓存策略。

每次页面加载只启动一次版本检查，最多等待 5 秒；失败或内容无效时沿用原有缓存策略。卡库下载失败时沿用上一份完整缓存，保留原版本号，刷新页面后继续尝试更新。没有可用缓存时可在当前页面重新加载资源。点击「知道了」可隐藏本次提示，随后从账号菜单再次加载。页面内跳转不会重新初始化卡库，获取后续更新需要刷新页面。超先行 Lua 脚本仍在录像演算需要时单独检查版本和下载。

在组卡器打开本地或个人云卡组时，如果卡组含有可能的先行卡编号，客户端会查询[百鸽卡号变更记录的萌卡镜像](https://ygocdb-mirror.moecube.com/api/v0/idChangelog.jsonp)。只有对照表给出正式编号、且当前正式卡库确实收录了目标卡，才会在原位置替换并保存到原卡组。没有对应记录或查询失败时保留原编号。仅有离线缓存的云卡组会等服务器确认内容后再更新，避免覆盖其他设备的修改。

## 5 MB 分段下载

`src/infra/resourceCache.ts` 为两份卡库启用 `pfetch` 的 `chunkSize: 5_000_000`。其他初始化配置、WebAssembly、程序和图片保持现有请求方式。

实测正式卡库发出两个请求：

```http
Range: bytes=0-4999999
Range: bytes=5000000-8087551
```

两次响应均为 `206 Partial Content`。先行卡库小于 5 MB，只需一次请求，服务器返回整个 69,632 字节文件对应的部分内容响应。

实现会顺序下载各段，失败时最多重试当前段两次。每次请求独立计算 30 秒超时，超时包含响应体读取。完成前校验分段位置、长度、总长度、ETag 和 Last-Modified，随后按字节顺序拼成完整响应，交给 sql.js 初始化。

服务器忽略 Range 并返回 `200 OK` 时，直接使用该完整响应。如果浏览器不能读取 Content-Range，或响应声明使用压缩表示，则重新完整下载。HTTP 允许服务器忽略 Range，详见 [RFC 9110 第 14 节](https://www.rfc-editor.org/rfc/rfc9110.html#name-range-requests)。当前 CDN 已开放 Range 请求和 Content-Range 等响应头，真实 Chrome 请求已验证可用。

正式卡库的各段若在总长度、ETag 或 Last-Modified 上不一致，客户端会丢弃本轮分段，为原地址追加一次性 `retry` 参数并尝试一次不带 Range 的[整包下载](release-database-recovery.md)。整包通过 HTTP 和 SQLite 校验后才写入原缓存键。失败时仍可使用上一份完整缓存，没有可用缓存时可从提示或账号菜单重新加载。

分段不会降低总下载量。sql.js 仍需拿到完整卡库才能初始化。不保存未完成分段，下载完成后才写入 IndexedDB；刷新页面时按上述缓存和版本规则决定是否重新下载。

## 验证

```bash
npx tsc --noEmit
npx eslint src/infra/pfetch.ts src/middleware/sqlite/index.ts
npm run build
npx playwright test tests/e2e/resource-download.spec.ts --workers=1
npx playwright test tests/e2e/pre-release-database.spec.ts tests/e2e/pre-release-scripts.spec.ts --workers=1
```

下载测试覆盖真实 5 MB 分段边界、拼接后的 SHA-256、服务器忽略 Range、缺失 Content-Range、当前段重试、错误偏移、截断内容、文件版本变化、响应体超时、取消和首页卡库初始化。现有自定义服务器的 2 项兼容性测试也已通过。
