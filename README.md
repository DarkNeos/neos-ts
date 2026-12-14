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

## Showcase

[▶ Watch the replay (22 seconds)](https://cdn.jsdelivr.net/gh/DarkNeos/neos-ts@7fc01d881e779584b355d89c881dc2d48e3b6f5c/screenshots/replay.mp4) · [Download MP4](https://raw.githubusercontent.com/DarkNeos/neos-ts/7fc01d881e779584b355d89c881dc2d48e3b6f5c/screenshots/replay.mp4)

Pause to inspect Maiden of White’s effect. Step forward to see Blue-Eyes White Dragon return to the field, then resume at 1.5× speed.

![Turn 2 of a replay with the attack target on the field, Maiden of White’s effect on the left and Chain Link 1 on the right](./screenshots/replay-chain.webp)

**Duel lobby** — Choose a deck and a game mode, or open a saved replay.

![The duel lobby with Sky Striker Ace selected, ranked and casual queues, custom rooms and the replay option](./screenshots/duel-lobby.webp)

**Deck editor** — Search by card name and read the effects of Sky Striker Ace - Raye alongside your deck.

![Raye’s card details, the Main, Extra and Side Decks, and the results of a Sky Striker search](./screenshots/deck-editor.webp)

## Development and field artwork

The [neos-field](https://github.com/DarkNeos/neos-field) CI converts upstream field artwork to WebP. This project pins the images and their manifest together using a Git submodule. Initialize it before development or builds:

```sh
npm run fields:init
npm ci
npm run dev
```

Run `npm run typecheck` to check types with tsrs. CI and `npm run fmt` use the same command. For comparison, `npm run typecheck:tsc` runs TypeScript 5.9.3. tsrs ships native binaries for macOS, Windows and Linux on x64 and arm64. Vite still handles development and production builds.

Run `npm run fields:update` to adopt the latest artwork, then validate and commit the updated `neos-filed` pointer. No WebP encoder is required in the main project. Development and production keep the `/neos-assets/fields/<card-code>.webp` URLs and the existing remote fallback.

## 🤝Contributing
Open a pull request against `main` on [GitHub](https://github.com/DarkNeos/neos-ts/pulls). Ready PRs receive a Codex review. After pushing a fix, maintainers can post `/codex-review` in the PR conversation. See the [review service guide](docs/codex-pr-review.md).

## 🔗Community
Neos is developed in [mycard](https://mycard.moe/) community, join the [QQ Chat](https://github.com/DarkNeos/ygopro-doc/blob/main/assets/ygo_qq.png), where you can ask questions and make discussions.

## Why we develop Neos?
- [Document](./docs/release-2023_02_19_CN.md) by the author
- [Post](https://ygobbs.com/t/ygopro%E7%BD%91%E9%A1%B5%E7%89%88%E5%BC%80%E5%8F%91%E8%BF%9B%E5%B1%95/403397) in [ygobbs](https://ygobbs.com/) forum

## Lincese
                    GNU GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.
