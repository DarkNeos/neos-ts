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

English | [简体中文](./README-zh_CN.md)

Neos is web version of [Yu-Gi-Oh!](https://www.yugioh-card.com/en/) game written in [TypeScript](https://www.typescriptlang.org/), [React.js](https://reactjs.org/) and [WebAssembly](https://webassembly.org/).

## Public Beta!!
NEOS has launched its public beta! For more details, please visit the [post](https://ygobbs.com/t/447323) on the Moecard community.

## ✨ Features

- **Competitive Match**
  - Battle against tens of thousands of other players in MyCard Ladder, striving to become the strongest. Rankings are announced and rewards are distributed at 22:00 on the last day of each month.
- **Entertainment Match**
  - Set aside victory and defeat for now, and enjoy the thrill of dueling. The top 20 most-used decks in ranked matches from the past week will be temporarily disabled.
- **MC Watching List**
  - Watch ongoing duels on MyCard.
- **Single Mode**
  - Start a duel against AI on the Koishi 7210 server to test your deck or simply pass the time.
- **Custom Room**
  - Create a custom duel room to easily battle with friends.
- **Replay**
  - Freely review past duels and savor those thrilling moments of reversal.

## 📦Quick Start
See the [player guide](https://doc.neos.moe/docs/category/%E7%8E%A9%E5%AE%B6%E6%8C%87%E5%8D%97) for details.

## Duel video and screenshots

Watch a turn unfold as monsters enter the field and card effects form a chain.

https://github.com/user-attachments/assets/4b6c6036-b7ed-4155-a542-abd5c773e4e7

**The full field.** A single card is set in the center of the opponent’s back row. Both players’ monsters, Spell & Trap Zones and Life Points are visible.

![Both players’ fields with one face-down card in the center of the upper back row](./screenshots/duel-set.webp)

**Special Summon.** A turquoise ring surrounds Blue-Eyes White Dragon as it enters the field. Its card details on the left show 3000 ATK and 2500 DEF.

![Blue-Eyes White Dragon appearing inside the summon ring beside its open card details](./screenshots/duel-summon.webp)

## Document
See the [Document for Neos](https://doc.neos.moe).

## Development and field artwork

The [neos-field](https://github.com/DarkNeos/neos-field) CI converts upstream field artwork to WebP. This project pins the images and their manifest together using a Git submodule. Initialize it before development or builds:

```sh
npm run fields:init
npm ci
npm run dev
```

Run `npm run typecheck` to check types with tsrs. CI and `npm run fmt` use the same command. For comparison, `npm run typecheck:tsc` runs TypeScript 5.9.3. tsrs ships native binaries for macOS, Windows and Linux on x64 and arm64. Vite still handles development and production builds.

Run `npm run fields:update` to adopt the latest artwork, then validate and commit the updated `neos-filed` pointer. No WebP encoder is required in the main project. Development and production keep the `/neos-assets/fields/<card-code>.webp` URLs and the existing remote fallback.

## Deployed
* https://neos.moecube.com by Mycard community
* https://www.neos.moe by [Cloudflare](https://www.cloudflare.com/)

## 🤝Contributing
Open a pull request against `main` on [GitHub](https://github.com/DarkNeos/neos-ts/pulls).

## 🔗Community
Neos is developed in [mycard](https://mycard.moe/) community, join the [QQ Chat](https://github.com/DarkNeos/ygopro-doc/blob/main/assets/ygo_qq.png), where you can ask questions and make discussions.

## Why we develop Neos?
- [Document](./docs/release-2023_02_19_CN.md) by the author
- [Post](https://ygobbs.com/t/ygopro%E7%BD%91%E9%A1%B5%E7%89%88%E5%BC%80%E5%8F%91%E8%BF%9B%E5%B1%95/403397) in [ygobbs](https://ygobbs.com/) forum

## Authors
- Chunchi Che ([@SKTT1Ryze](https://github.com/SKTT1Ryze))
- timelic [@timelic](https://github.com/timelic)

## Lincese
                    GNU GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.
