<h1><a href="https://neos.moecube.com"><img src="./neos-assets/neos-logo.svg" height="88" alt="Neos"></a></h1>

[English](./README.md) · 简体中文

Neos 是在浏览器里玩《游戏王》的客户端。你可以组好卡组，连入 YGOPro 服务器决斗，也可以打开录像，逐步查看每次操作后的牌面。

**[进入 Neos 萌卡站](https://neos.moecube.com)** · [Cloudflare 镜像站](https://www.neos.moe) · [玩家指南](https://doc.neos.moe/docs/category/%E7%8E%A9%E5%AE%B6%E6%8C%87%E5%8D%97)

## 开始第一场决斗

1. 在首页选择「登录游戏」。已经登录时，点击「开始游戏」进入决斗大厅。
2. 在大厅选好出战卡组。想先换几张卡，可以打开「卡组编辑」。
3. 选择「MC竞技匹配」或「MC娱乐匹配」。进入候场室后，核对卡组，点击「决斗准备」。

和朋友约战时，在「MC服自定义房间」分享房间码。想找 AI 试牌，可以从「单人模式」选择对手和服务器。

想看别人打牌，可以从「MC观战列表」进入正在进行的决斗，也可以在「录像回放」中打开保存的文件。

## 决斗实录

主要阶段 1，玩家发动魔法卡。场地右侧随即显示连锁 1。

https://github.com/user-attachments/assets/4b6c6036-b7ed-4155-a542-abd5c773e4e7

![上方后场有一张里侧表示的卡，左右各有两个空位](./screenshots/duel-set.webp)

*主要阶段 2，对手的魔法与陷阱区域中央盖着一张卡。*

![「青眼白龙」在下方场区的光环中现身，左侧展开了卡片详情](./screenshots/duel-summon.webp)

*「青眼白龙」特殊召唤登场，攻击力 3000。*

## 一次抽卡如何显示在场上

联机时，对局服务器通过 WebSocket 发来决斗消息。播放 YRP 或 YRP2 时，浏览器里的 WebAssembly 决斗引擎会按录像中保存的玩家操作重演对局。YRP3D 已经带有逐条决斗记录，可以直接读取。

```mermaid
flowchart TD
    server["YGOPro 对局服务器"] -->|实时数据包| socket
    yrp["YRP / YRP2 文件"] --> engine
    yrp3d["YRP3D 文件"] -->|决斗记录| stream
    subgraph browser["浏览器中的 Neos"]
        engine["WASM 决斗引擎"] -->|决斗记录| stream["LocalReplayStream"]
        socket["WebSocket"] --> decode["handleSocketMessage · 按序解码"]
        stream --> decode
        decode --> handlers["决斗消息处理函数"]
        handlers --> stores["卡片与场地状态 · Valtio"]
        stores --> field["决斗场 · React"]
    end
```

以抽卡为例。两条数据流进入[同一个消息处理入口](src/service/onSocketMessage.ts)，再由[决斗消息分发器](src/service/duel/gameMsg.ts)调用[抽卡处理函数](src/service/duel/draw.ts)。它把卡片从卡组移入手牌，[场地组件](src/ui/Duel/PlayMat/Mat/index.tsx)读取这份状态，将卡片显示在手牌区。

组卡发生在入场之前。编辑器从[正式与超先行卡库](src/api/ocgcore/cardSources.ts)检索卡片，用[草稿](src/stores/deckDraftStore.ts)保留编辑中的改动。[本地卡组](src/stores/deckStore.ts)写入 IndexedDB，[个人云卡组](src/stores/personalCloudDeckStore.ts)通过 MDPro 读写，并按账号缓存。进入候场室后，客户端把选好的卡组发给对局服务器。

## 本地运行

安装 Node.js 24，在克隆的仓库根目录依次执行以下命令，获取固定版本的场地图、安装依赖并启动 Vite。

```sh
npm run fields:init
npm ci
npm run dev
```

打开 Vite 输出的本地地址。运行 `npm run typecheck` 可以使用与 CI 相同的 tsrs 类型检查，`npm run typecheck:tsc` 则使用 TypeScript 做对照。要升级[场地图资源](https://github.com/DarkNeos/neos-field)，运行 `npm run fields:update`，验证后提交更新的子模块指针。

## 项目与社区

Neos 的作者是 Chunchi Che（[@SKTT1Ryze](https://github.com/SKTT1Ryze)）和 [timelic](https://github.com/timelic)。可以在[作者手记](./docs/release-2023_02_19_CN.md)里了解项目的来历，也可以加入[萌卡社区](https://mycard.moe/)的 [QQ 群](https://github.com/DarkNeos/ygopro-doc/blob/main/assets/ygo_qq.png)交流。

参与开发请先阅读[贡献指南](AGENTS.md)，向 [GitHub 的 main 分支提交 PR](https://github.com/DarkNeos/neos-ts/pulls)。项目采用 [GNU GPL v3 许可证](LICENSE)。

[![仓库主要语言](https://img.shields.io/github/languages/top/DarkNeos/neos-ts?style=for-the-badge)](https://www.typescriptlang.org/)
[![React 版本](https://img.shields.io/badge/react.js-%5E18.2.0-yellow?style=for-the-badge&logo=react)](https://reactjs.org/)
[![项目许可证](https://img.shields.io/github/license/DarkNeos/neos-ts?color=&style=for-the-badge)](LICENSE)
