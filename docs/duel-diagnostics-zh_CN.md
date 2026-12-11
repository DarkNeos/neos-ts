# Neos 对局诊断：玩家说「这局崩了」，能查到什么？

[English](duel-diagnostics.md)

玩家最容易提供的是出问题的大致时间和当时看到的现象。今天，维护者通常还得请玩家找浏览器控制台或导出录像，才能继续排查。本文建议给每次连接分配一个可复制的**诊断编号**。维护者凭编号在内网查询客户端版本、最后已上报的对局阶段，以及前后记录的错误。玩家在大厅遇到的报错，也可以按版本和错误类型汇总。

本文保留调研时的设计与示例。已部署的接收端、客户端入口、构建登记和验证方法见[诊断部署说明](diagnostics-deployment.md)。试点和生产均采用团队自有的 HTTPS 接收服务及内网 PostgreSQL。公开入口只接收事件，查询、源码映射和备份都留在内部。

## 今天能从哪里找证据

| 玩家看到的现象 | 现有证据和局限 |
| --- | --- |
| 页面显示「页面加载失败」 | React Router 的根错误边界通过 `useRouteError()` 取得异常，把错误对象写入玩家的浏览器控制台。首页提供重载，其他页面会跳回首页；跳转时控制台记录可能丢失。点击事件里的异常、未处理的 Promise 拒绝也可能单独出现在控制台。生产入口尚无统一的错误上报。[路由](../src/ui/NeosRouter.tsx) · [错误页](../src/ui/RouteError.tsx) · [应用入口](../src/main.tsx) |
| 连不上房间，或对局中提示掉线 | WebSocket 打开时会在控制台记一行并开始握手。建连超时为 15 秒，服务端确认入房另等最多 20 秒。连接状态保存在内存，玩家能看到提示，有时还能保存录像。客户端主动关闭连接会抑制后续关闭通知；意外关闭时，当前处理器没有保留浏览器提供的关闭细节。仅凭提示，无法分清网络中断、服务端关闭或收发处理失败。[握手](../src/service/onSocketOpen.ts) · [连接流](../src/infra/stream.ts) · [会话管理](../src/ui/Match/util.ts) · [发送路径](../src/middleware/socket.ts) · [状态](../src/stores/connectionStore.ts) · [页面提示](../src/ui/Shared/ConnectionStatus/index.tsx) |
| 画面卡在某个阶段 | 实时收包时，客户端先拆包并调用 `record`，随后才排队处理消息和播放演出。所以录像的最后一包可能比画面实际到达的阶段更靠后。录制器保留游戏消息、服务端录像及座位和昵称信息，操作历史还可能含有卡号和提示文本。页面仍在且有录制内容时，玩家可以下载 YRP3D 并自行决定是否分享。下载前的录像归档保存在内存中。[收包入口](../src/middleware/socket.ts) · [录像归档](../src/stores/replayStore.ts) · [操作历史](../src/stores/historyStore.ts) · [保存录像](../src/ui/Shared/SaveReplayButton.tsx) · [顺序分发](../src/service/onSocketMessage.ts) |
| 浏览器或渲染进程突然退出 | 进程可能来不及执行错误回调或发完请求，内存中的记录也可能随之消失。已保存的录像仍可能可用。即使接入拟议服务，维护者也只能看到退出前已入库的事件。最后一条记录之后再无消息，可能是进程被终止、用户关页、页面挂起、离线或上报失败；据此无法确定是否内存耗尽、准确退出时间或原生调用栈。[浏览器页面生命周期](https://developer.chrome.com/docs/web-platform/page-lifecycle-api) |

开发时另有一个可选的 Vite 动画调试服务。启动专用服务并在浏览器启用调试后，它会把浏览器错误和 DOM、卡面快照写到服务所在主机的 `/tmp`。这些数据包含手牌属性、客户端地址等信息，只适用于受控复现。[调试客户端](../scripts/animation-debug-client.js) · [调试服务](../scripts/animation-debug-server.mjs)

## 拟采集的最少字段

### 玩家从哪里取得编号

在实时连接初始化前用 `crypto.randomUUID()` 生成本次尝试的 `case_id`，同时把编号和时间保存在本机。候场页、对局菜单和掉线提示都提供「复制诊断编号」，旁边显示可手动选取的完整编号。玩家反馈时附上编号及大致出错时间即可。编号标识一位玩家的一次连接尝试；换副卡组后开始下一局时递增 `game_no`，重连或对手使用各自的编号。

页面异常时，在错误页显示编号。非首页的错误页目前会自动跳回首页，因此应在跳转前保存编号。拟在首页和大厅的「帮助与反馈 → 最近诊断编号」按时间列出近期记录，方便页面重载、重连或进程退出后查找。只保留编号、时间和页面类别，七天后过期。大厅和组卡页报错使用各自页面实例的编号，在捕获错误时保存；仅打开首页不会覆盖上次故障。若本地存储不可用或已清除，当前页面仍可显示编号，重新打开后可能无法找回。

| 字段 | 含义与来源 |
| --- | --- |
| `case_id`、`seq`、`release` | 新增。每个诊断编号内按观察顺序递增分配 `seq`；重试沿用原序号，以 `(case_id, seq)` 去重。为每份生产构建写入不可变的 `release`，将对应提交和可用的源码映射文件（source map）放在内部发布存储。包版本、握手版本和预发布卡片资源版本都不足以唯一确定玩家运行的网页构建。[构建配置](../package.json) · [资源版本](../src/infra/resourceVersion.ts) |
| `event`、`route`、`received_at` | 新增。事件名和页面名使用限定枚举，页面只记 `lobby`、`duel` 等类别。接收服务写入 UTC 入库时间，用于筛选和过期清理。重试可能晚到，还原现场时按 `seq` 排序。 |
| `game_no`、`turn`、`phase` | 按实际处理的开局事件统计局次，从客户端状态读取已应用的回合和阶段。实时对局中的错误事件也带上这三个值，未知时留空。除了新回合和新阶段消息，战斗及伤害步骤也会改变阶段。[开局](../src/service/duel/start.ts) · [回合](../src/service/duel/newTurn.ts) · [阶段](../src/service/duel/newPhase.ts) · [战斗](../src/service/duel/battle.ts) · [伤害步骤](../src/service/duel/duelEvent.ts) |
| `error_kind`、可选的 `frame` | 新增。错误限定为 `ws_timeout`、`ws_closed`、`dispatch_error`、`TypeError` 等类别，未知归入 `other`。脚本错误若能取得位置，只记发布清单里的应用脚本标识和数字行列号。维护者可用同一构建的私有源码映射定位。 |

## 上报时机、隐私和保留期

### 全站共用的渲染错误入口

大厅、组卡和对局共用一个 React 页面错误边界，放在根布局展示子路由内容的位置。该边界的 `componentDidCatch` 把错误交给统一上报函数。React Router 已经在根路由配置了 `RouteError`，会先接住其子树的异常。只在 `main.tsx` 的 `RouterProvider` 外面包一层，可能收不到这些页面错误。应用最外层可复用同一边界，为路由外的 Provider 提供兜底；路由加载失败仍由 `RouteError` 经同一上报函数记为 `route_error`。[应用入口](../src/main.tsx) · [路由树](../src/ui/NeosRouter.tsx) · [根布局](../src/ui/Layout/index.tsx) · [路由错误边界](https://reactrouter.com/6.30.1/route/error-element)

| 发生渲染错误的页面 | 写入的 `route` | 错误页显示、维护者查询的 `case_id` |
| --- | --- | --- |
| 大厅 `/match/*` | `lobby` | 当前大厅页面的编号 |
| 组卡 `/build` | `build` | 当前组卡页面的编号 |
| 实时对局 `/duel` | `duel` | 当前连接尝试的编号，沿用其事件序号，并带上最后已知的局次、回合和阶段 |
| 回放或无当前实时连接的 `/duel` | `duel` | 当前页面实例的独立编号，局次、回合和阶段留空 |

页面标识和编号由公共入口提供，首帧渲染就可取得。路由过渡时，布局可能暂时显示上一页。将页面边界连同它对应的页面标识、编号一起保留在展示中的子树上，避免把仍在显示的大厅错误归到即将打开的组卡页。新页面使用自己的边界状态，错误界面不依赖刚刚出错的子树。上报、复制和跳转前本地保存都使用同一编号。同一异常经多个入口时只生成一条事件。成功入库后，维护者用下文同一条按编号的查询即可查到 `render_error`、页面、版本、异常类别和可用的脚本位置。[切页逻辑](../src/ui/Layout/routeVeil.ts) · [React 错误边界](https://react.dev/reference/react/Component#componentdidcatch)

验收时，分别让这三个页面在首次渲染时抛出 `TypeError`，从错误页或返回首页后的「最近诊断编号」取得编号。每个编号应只查到本次的一条渲染错误，页面符合上表；对局编号还应查到出错前的阶段。再从回放入口进入同一条 `/duel` 路由并触发渲染异常，用错误页编号应只能查到当次页面错误，不能查到此前实时对局的事件。另让路由加载器失败，确认它只产生 `route_error`。[回放入口](../src/ui/Match/ReplayModal/index.tsx)

### 其他错误与事件

- **类型和异步错误。** TypeScript 静态类型错误由 CI 的 `npm run typecheck` 报出。浏览器中的 `TypeError` 属于运行时异常。`event` 表示捕获入口，`error_kind` 表示异常类别。普通点击处理抛错由 `window.addEventListener("error", …)` 采集（`script_error`），未处理的 Promise 拒绝走 `unhandledrejection`，已捕获的初始化或分发失败在捕获处记录。采集器启动前的异常或没有抛错的画面异常仍可能缺少记录。[CI 类型检查](../.github/workflows/ci.yml)
- **实时对局。** 记录连接尝试、服务端确认入房、开局、阶段变化、连接关闭或出错、主动离开和已观察到的对局结束。状态更新生效后即可记录，无需等演出完成。采集器跟随当前连接并核对连接尝试标记，连接被替换时停用旧采集器。本地导入、跳转和播放录像均排除在实时事件之外。[入房确认](../src/service/room/joinGame.ts) · [胜负结果](../src/service/duel/win.ts) · [对局结束](../src/service/room/duelEnd.ts)
- **送达。** 重要事件在后台及时发送，对局处理和页面跳转照常进行。对局页面可见且暂时没有新事件时，每分钟补报一次当前状态。页面转入后台时尝试用 keepalive 发送小批量事件。浏览器接受发送请求（包括 `sendBeacon` 返回 true）只能说明已排队。接收服务在事务提交后才返回成功；暂时失败时沿用原编号和序号，按有上限的退避策略重试，过期或被永久拒绝时停止。[Beacon 规范](https://www.w3.org/TR/beacon/)
- **隐私。** 浏览器只构造表中允许的字段，接收端复核类型、枚举、长度和发布清单。请求省略 Cookie、认证头、来源页和 URL 查询串。记录中排除账号、房间密码、服务器地址、聊天、卡号、手牌、卡组、原始包、录像附件、自由文本错误及控制台或 DOM 操作轨迹。反向代理与接收服务均关闭诊断请求正文及可识别用户的访问日志。只有通过身份验证的维护者可以查询；玩家分享的编号只是检索条件。
- **流量。** 建议试点时每个请求最多 16 KiB，客户端最多缓冲 20 条。每个编号每分钟最多上报 12 条常规阶段或状态事件，另留 5 个不同错误的额度。超限时合并阶段变化，保留最新阶段；未发出的事件最多保留五分钟。服务端同时限制单个编号和总流量，按原因统计丢弃数，计数中不带诊断编号。
- **保留。** 查询窗口为最近七天，按接收时间每日清理过期行。需要备份时，先清理，再将快照加密保存在内部存储，诊断库的恢复副本及可用于还原数据的 WAL 归档同样要设置清理期限。目标是数据退出七天查询窗口后，在恢复介质上最多额外保留七天；接入共享集群前需与运维核实能兑现这个期限。恢复后先按当前时间清理，再开放查询。

## 维护者怎样查一局

以下是合成示例。假设玩家提供编号 `871dd99c-0be4-4386-952d-55284e13e216`，该客户端运行的构建为 `pilot-4a12f90`，表内为同一天的 UTC 时间。最后一列来自现有客户端行为；编号、构建标记、序号、接收时间和集中存储均需新增。

| seq | received_at | event | route | game_no | turn | phase | error_kind | 现有客户端观察 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 14:02:01 | attempt | lobby | — | — | — | — | 开始连接 |
| 2 | 14:02:03 | room_joined | lobby | — | — | — | — | 收到入房确认，设置 `joined` |
| 3 | 14:02:19 | game_started | waiting_room | 1 | — | — | — | `MSG_START` 改变房间状态，随后进入对局页面 |
| 4 | 14:02:22 | phase_changed | duel | 1 | 1 | DRAW | — | 已应用第一回合的抽卡阶段 |
| 5 | 14:02:29 | phase_changed | duel | 1 | 1 | MAIN1 | — | 已应用主要阶段 1 |
| 6 | 14:02:41 | connection_closed | duel | 1 | 1 | MAIN1 | ws_closed | 收到意外关闭回调 |

维护者向玩家取得编号及大致发生时间，在内网运行只读命令。第一条查询的参数 `$1` 为编号；命令自行绑定 `$2` 为七天前的 UTC 时间。最近观察到的事件排在第一行。

```sql
SELECT seq, received_at, release, route, event, game_no, turn, phase, error_kind, frame
FROM client_events
WHERE case_id = $1 AND received_at >= $2
ORDER BY seq DESC;
```

看到第 6 条时，可以回复玩家：「你的客户端版本是 `pilot-4a12f90`。第一局第一回合进入主要阶段 1 后，客户端观察到连接关闭。」如果第 6 条没来得及入库，查询会从第 5 条开始。此时只能确认最后已知阶段为 `MAIN1`，关闭原因未知。若一条记录都没有，先核对编号、时间窗口和接收服务的状态。

对于「更新后大厅一直报错」，无需玩家先进入对局。将 `$1` 绑定为发布版本，`$2` 仍为七天截止时间，即可按错误类别统计。要定位具体脚本，再查看对应记录的 `frame`。

```sql
SELECT release, error_kind, COUNT(*) AS reports
FROM client_events
WHERE route = 'lobby' AND error_kind IS NOT NULL
  AND release = $1 AND received_at >= $2
GROUP BY release, error_kind
ORDER BY reports DESC;
```

## 团队内部如何部署

现有 GitLab 流水线把静态站点同步到 MinIO。浏览器向团队自有域名上的 `POST /v1/events` 发送事件；请求经团队反向代理进入接收服务，服务用私网连接池访问 PostgreSQL。浏览器只持有 HTTPS 地址。配置允许的站点来源及站点的 `connect-src`，请求省略凭据和来源页。[GitLab 部署配置](../.gitlab-ci.yml)

### 一批对局事件如何入库

每个请求携带一个诊断编号和构建版本。以上面时间线的最后两条为例，客户端发送的只是阶段变化和掉线摘要。整盘录像、原始包与手牌数据均不进入这个接口。

```json
{
  "case_id": "871dd99c-0be4-4386-952d-55284e13e216",
  "release": "pilot-4a12f90",
  "events": [
    {"seq": 5, "event": "phase_changed", "route": "duel", "game_no": 1, "turn": 1, "phase": "MAIN1"},
    {"seq": 6, "event": "connection_closed", "route": "duel", "game_no": 1, "turn": 1, "phase": "MAIN1", "error_kind": "ws_closed"}
  ]
}
```

每条事件在 `client_events` 中占一行。示例表结构如下。接收时间由数据库生成；页面独立报错时，局次、回合和阶段可以为空。

```sql
CREATE TABLE client_events (
    case_id uuid NOT NULL,
    seq integer NOT NULL CHECK (seq > 0),
    release text NOT NULL,
    event text NOT NULL,
    route text NOT NULL,
    game_no integer,
    turn integer,
    phase text,
    error_kind text,
    frame text,
    received_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY (case_id, seq)
);
CREATE INDEX client_events_expiry ON client_events (received_at);
CREATE INDEX client_events_errors ON client_events (release, route, error_kind, received_at)
    WHERE error_kind IS NOT NULL;
```

接收服务先校验整个批次的限额、发布清单、字段类型和枚举，再开启一个短事务。对每个事件绑定参数执行下列写入，缺少的可选字段绑定为 NULL；全批提交后返回成功。暂时失败则回滚，客户端可按原序号重试。若事务已提交但应答丢失，重试会跳过已有行，从而保留第一次收到的内容和时间。[PostgreSQL INSERT](https://www.postgresql.org/docs/current/sql-insert.html)

```sql
INSERT INTO client_events
    (case_id, seq, release, event, route, game_no, turn, phase, error_kind, frame)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
ON CONFLICT (case_id, seq) DO NOTHING;
```

### 数据库与维护职责

试点即用内部 PostgreSQL。多个接收实例可以并发写入同一张表，维护者按编号或版本读取。数据库仅对内网开放。接收角色只获写入及判重所需权限，查询命令使用独立只读角色，定时清理使用单独的维护角色。凭诊断编号不能直接读取数据库。维护者用两条查询及私有源码映射确认现场，再把最后可确认的阶段和错误反馈给玩家。

优先复用满足容量与保留期要求的内部 PG 实例。若要新建，预算需包括实例、存储、加密备份、恢复演练和值班。以每天 1,000 场、每场 16 条事件、另外 500 条页面错误估算，每天是 16,500 行。按每行 0.5 KB 计，七天约 58 MB 事件内容，索引、WAL 和备份另计。试点时监测提交延迟、磁盘用量、拒收批次和过期清理结果。
