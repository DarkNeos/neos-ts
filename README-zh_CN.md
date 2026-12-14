<p align="center">
  <a href="https://neos.moecube.com">
     <img src="./neos-assets/neos-logo.svg" height="128">
    <h1 align="center">NEOS</h1>
  </a>
</p>


<p align="center">
  <a aria-label="Language" href="https://www.typescriptlang.org/">
    <img alt="" src="https://img.shields.io/github/languages/top/DarkNeos/neos-ts?style=for-the-badge">
  </a>
  <a aria-label="React" href="https://reactjs.org/">
    <img alt="" src="https://img.shields.io/badge/react.js-%5E18.2.0-yellow?style=for-the-badge&logo=react">
  </a>
  <a aria-label="License" href="https://github.com/DarkNeos/neos-ts/blob/main/LICENSE">
    <img alt="" src="https://img.shields.io/github/license/DarkNeos/neos-ts?color=&style=for-the-badge">
  </a>
</p>

[English](./README.md) | 简体中文

Neos是一个基于[TypeScript](https://www.typescriptlang.org/)，[React.js](https://reactjs.org/)和[WebAssembly](https://webassembly.org/)开发的网页版[游戏王](https://www.yugioh-card-cn.com/)对战平台。

## ✨ 功能

- **竞技匹配**
  - 与MyCard天梯其他数万名玩家激战，力争最强。每月最后一天22点结算，公布排名并获取奖励。
- **娱乐匹配**
  - 暂且搁置胜负，享受决斗的乐趣。过去一周竞技匹配使用数最多的20个卡组将被禁用。
- **MC观战列表**
  - 观看萌卡服务器上正在进行的决斗。
- **单人模式**
  - 在Koishi 7210服务器上开启一场与AI的决斗，验证自己的卡组，或者只是打发时间。
- **自定义房间**
  - 创建自定义规则的房间，与好友约战。
- **录像回放**
  - 自由查看进行过的决斗，回味那些精彩的逆转瞬间。

## Showcase

[▶ 观看回放操作（22 秒）](https://cdn.jsdelivr.net/gh/DarkNeos/neos-ts@7fc01d881e779584b355d89c881dc2d48e3b6f5c/screenshots/replay.mp4) · [下载 MP4](https://raw.githubusercontent.com/DarkNeos/neos-ts/7fc01d881e779584b355d89c881dc2d48e3b6f5c/screenshots/replay.mp4)

暂停回放，查看「白色少女」发动的效果。单步推进，看看「青眼白龙」如何回到场上，再以 1.5 倍速继续播放。

![回放第 2 回合，场上的箭头指向攻击对象，左侧显示「白色少女」的效果，右侧显示正在处理的连锁 1](./screenshots/replay-chain.webp)

**决斗大厅** — 选择出战卡组和对战模式，或打开保存的录像。

![决斗大厅已选中 Sky Striker Ace 卡组，展示竞技匹配、娱乐匹配、自定义房间和录像回放等入口](./screenshots/duel-lobby.webp)

**卡组编辑** — 按卡名搜索「闪刀」，对照当前卡组查看「闪刀姬-零衣」的效果。

![左侧显示「闪刀姬-零衣」的卡图与效果，中间排列主卡组、额外卡组和副卡组，右侧是搜索结果](./screenshots/deck-editor.webp)

## 开发与场地图资源

场地图由 [neos-field](https://github.com/DarkNeos/neos-field) 的 CI 从上游转换为 WebP，当前项目通过 Git submodule 固定图片和清单的版本。首次开发或构建前初始化该依赖：

```sh
npm run fields:init
npm ci
npm run dev
```

运行 `npm run typecheck` 用 tsrs 检查类型。CI 和 `npm run fmt` 使用同一个命令；需要对照结果时，运行 `npm run typecheck:tsc` 即可使用 TypeScript 5.9.3。tsrs 为 macOS、Windows 和 Linux 提供 x64 和 arm64 原生包。开发服务器和生产构建仍使用 Vite。

更新场地图时运行 `npm run fields:update`，验证后将 `neos-filed` 的新提交指针纳入主项目提交。主项目无需安装 WebP 转换器。开发和生产环境继续使用 `/neos-assets/fields/<卡号>.webp`，无法加载时仍回退到远程场地图。

## 🤝贡献
请在 [GitHub](https://github.com/DarkNeos/neos-ts/pulls) 上向 `main` 分支提交 PR。

## 🔗Community
Neos目前在[萌卡社区](https://mycard.moe/)部署， 欢迎加入[QQ群](https://github.com/DarkNeos/ygopro-doc/blob/main/assets/ygo_qq.png)和我们一起交流。

## 为什么要开发Neos？
- [作者写的一篇文档](./docs/release-2023_02_19_CN.md)
- 在[ygobbs论坛](https://ygobbs.com/)发布的[帖子](https://ygobbs.com/t/ygopro%E7%BD%91%E9%A1%B5%E7%89%88%E5%BC%80%E5%8F%91%E8%BF%9B%E5%B1%95/403397)

## 开源许可证
                    GNU GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.
