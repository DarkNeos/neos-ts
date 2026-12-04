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

Neos 是网页版[游戏王](https://www.yugioh-card-cn.com/)对战平台。你可以在「卡组编辑」中搜索卡片、组建卡组，也可以导入已有的 YDK 卡组。在决斗大厅选好卡组后，就能匹配对手，或创建房间与好友对战。想复盘时，打开「录像回放」载入对局录像，即可暂停或逐步查看场上的变化。

## 公测!!
NEOS现在开启公测啦，详情请移步[萌卡社区帖子](https://ygobbs.com/t/447323)。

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

## 📦快速开始
请移步[玩家向导](https://doc.neos.moe/docs/category/%E7%8E%A9%E5%AE%B6%E6%8C%87%E5%8D%97)

## 决斗录像与截图

这段实机录像记录了一个回合中的怪兽登场和效果连锁。

https://github.com/user-attachments/assets/4b6c6036-b7ed-4155-a542-abd5c773e4e7

**决斗全景。** 对方后场正中盖着一张卡。双方的怪兽、魔法与陷阱区域以及剩余生命值都在画面中。

![双方场区全景，上方后场正中有一张盖放的卡](./screenshots/duel-set.webp)

**特殊召唤。**「青眼白龙」登场时，青色光环在它周围亮起。左侧卡片详情显示它的攻击力为 3000，守备力为 2500。

![「青眼白龙」出现在召唤光环中，左侧显示卡名、卡图和攻守数值](./screenshots/duel-summon.webp)

## 文档
请移步[Neos文档](https://doc.neos.moe)。

## 开发与场地图资源

场地图由 [neos-field](https://github.com/DarkNeos/neos-field) 的 CI 从上游转换为 WebP，当前项目通过 Git submodule 固定图片和清单的版本。首次开发或构建前初始化该依赖：

```sh
npm run fields:init
npm ci
npm run dev
```

运行 `npm run typecheck` 用 tsrs 检查类型。CI 和 `npm run fmt` 使用同一个命令；需要对照结果时，运行 `npm run typecheck:tsc` 即可使用 TypeScript 5.9.3。tsrs 为 macOS、Windows 和 Linux 提供 x64 和 arm64 原生包。开发服务器和生产构建仍使用 Vite。

更新场地图时运行 `npm run fields:update`，验证后将 `neos-filed` 的新提交指针纳入主项目提交。主项目无需安装 WebP 转换器。开发和生产环境继续使用 `/neos-assets/fields/<卡号>.webp`，无法加载时仍回退到远程场地图。

## 部署站点
* 在萌卡社区部署的站点：https://neos.moecube.com
* 在[Cloudflare](https://www.cloudflare.com/)部署的站点：https://www.neos.moe

## 🤝贡献
请在 [GitHub](https://github.com/DarkNeos/neos-ts/pulls) 上向 `main` 分支提交 PR。

## 🔗Community
Neos目前在[萌卡社区](https://mycard.moe/)部署， 欢迎加入[QQ群](https://github.com/DarkNeos/ygopro-doc/blob/main/assets/ygo_qq.png)和我们一起交流。

## 为什么要开发Neos？
- [作者写的一篇文档](./docs/release-2023_02_19_CN.md)
- 在[ygobbs论坛](https://ygobbs.com/)发布的[帖子](https://ygobbs.com/t/ygopro%E7%BD%91%E9%A1%B5%E7%89%88%E5%BC%80%E5%8F%91%E8%BF%9B%E5%B1%95/403397)

## 作者列表
- Chunchi Che ([@SKTT1Ryze](https://github.com/SKTT1Ryze))
- timelic [@timelic](https://github.com/timelic)

## 开源许可证
                    GNU GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.
