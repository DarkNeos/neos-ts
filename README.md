<h1><a href="https://neos.moecube.com"><img src="./neos-assets/neos-logo.svg" height="88" alt="Neos"></a></h1>

English · [简体中文](./README-zh_CN.md)

Neos is a browser client for Yu-Gi-Oh! Build a Deck, duel on YGOPro servers, or open a replay and step through the field one move at a time.

**[Play Neos on MyCard](https://neos.moecube.com)** · [Cloudflare mirror](https://www.neos.moe) · [Player guide](https://doc.neos.moe/docs/category/%E7%8E%A9%E5%AE%B6%E6%8C%87%E5%8D%97)

## Your first duel

1. On the home screen, choose **Sign in to play**, or **Start game** if you're already signed in.
2. Pick a Deck in the lobby. Choose **Deck Edit** if you want to change it first.
3. Choose **Competitive Matchmaking** or **Casual Matchmaking**. In the waiting room, check your Deck and select **Duel Ready**.

To face a friend, share a room code from **MyCard Custom Room**. **Single Player Mode** pairs you with a server-hosted AI opponent.

To watch a duel, pick a live table from **Spectator List** or open a saved file under **Replay**.

## On the field

A Spell starts a Chain in Main Phase 1. Watch the Chain Link appear beside the field.

https://github.com/user-attachments/assets/4b6c6036-b7ed-4155-a542-abd5c773e4e7

![A single face-down card between two empty zones on either side of the upper back row](./screenshots/duel-set.webp)

*Main Phase 2. The opponent has a card Set in the center Spell & Trap Zone.*

![Blue-Eyes White Dragon in a circle of light on the lower field, with its details open on the left](./screenshots/duel-summon.webp)

*Blue-Eyes White Dragon takes the field in a Special Summon with 3000 ATK.*

## How a move reaches the field

The duel server sends live moves over a WebSocket. For a YRP or YRP2 replay, Neos runs the saved player responses through a local WebAssembly duel engine. A YRP3D file already contains the game records for playback.

```mermaid
flowchart TD
    server["YGOPro duel server"] -->|Live packets| socket
    yrp["YRP / YRP2 file"] --> engine
    yrp3d["YRP3D file"] -->|Game records| stream
    subgraph browser["Neos in the browser"]
        engine["WASM duel engine"] -->|Game records| stream["LocalReplayStream"]
        socket["WebSocket"] --> decode["handleSocketMessage · decode in order"]
        stream --> decode
        decode --> handlers["Duel message handlers"]
        handlers --> stores["Card and field state · Valtio"]
        stores --> field["Duel field · React"]
    end
```

Follow a draw through the code. Both streams feed the [same message handler](src/service/onSocketMessage.ts). The [duel dispatcher](src/service/duel/gameMsg.ts) calls the [draw handler](src/service/duel/draw.ts), which moves the card into the player's hand. The [field component](src/ui/Duel/PlayMat/Mat/index.tsx) reads that hand from the card store.

Deck preparation takes a separate route. The editor searches the [release and prerelease card databases](src/api/ocgcore/cardSources.ts) and holds edits in a [draft](src/stores/deckDraftStore.ts). It saves [local Decks](src/stores/deckStore.ts) in IndexedDB and [personal cloud Decks](src/stores/personalCloudDeckStore.ts) through MDPro, with a cache for each account. The waiting room sends the selected Deck to the duel server.

## Run Neos locally

With Node.js 24 installed, run these commands in the cloned repository to fetch the pinned field artwork, install dependencies, and start Vite.

```sh
npm run fields:init
npm ci
npm run dev
```

Open the local URL printed by Vite. Run `npm run typecheck` for the same tsrs check as CI, or `npm run typecheck:tsc` to compare with TypeScript. To adopt new [field artwork](https://github.com/DarkNeos/neos-field), run `npm run fields:update`, verify it, and commit the updated submodule pointer.

## Project and community

[Chunchi Che](https://github.com/SKTT1Ryze) and [timelic](https://github.com/timelic) are the authors of Neos. Read the [project notes](./docs/release-2023_02_19_CN.md) for its history or join the [MyCard community](https://mycard.moe/) on [QQ](https://github.com/DarkNeos/ygopro-doc/blob/main/assets/ygo_qq.png).

For development, see the [contributor guide](AGENTS.md) and open [pull requests against main](https://github.com/DarkNeos/neos-ts/pulls). Neos uses the [GNU GPL v3](LICENSE).

[![Top repository language](https://img.shields.io/github/languages/top/DarkNeos/neos-ts?style=for-the-badge)](https://www.typescriptlang.org/)
[![React version](https://img.shields.io/badge/react.js-%5E18.2.0-yellow?style=for-the-badge&logo=react)](https://reactjs.org/)
[![Project license](https://img.shields.io/github/license/DarkNeos/neos-ts?color=&style=for-the-badge)](LICENSE)
