<p align="center">
  <img src="docs/images/logo.svg" width="88" alt="Node Connect logo">
</p>

<h1 align="center">Node Connect</h1>

<p align="center">
  An end-to-end encrypted chat where your wallet is your account.<br>
  Sign in with MetaMask, befriend people on chain and chat; messages are encrypted in your browser and the server only ever stores ciphertext.
</p>

<p align="center">
  <a href="https://node-connect-sigma.vercel.app"><strong>Live demo</strong></a>
  &middot;
  <a href="#try-it-live">Try it</a>
  &middot;
  <a href="#how-it-works">How it works</a>
  &middot;
  <a href="#run-it-locally">Run locally</a>
  &middot;
  <a href="contracts/Registry.sol">The registry contract</a>
</p>

<p align="center">
  <a href="https://github.com/A-RYAN-1/node-connect/actions/workflows/ci.yml"><img src="https://github.com/A-RYAN-1/node-connect/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/A-RYAN-1/node-connect/actions/workflows/uptime.yml"><img src="https://github.com/A-RYAN-1/node-connect/actions/workflows/uptime.yml/badge.svg" alt="Uptime"></a>
  <img src="https://img.shields.io/badge/Solidity-0.8.19-363636?logo=solidity&logoColor=white" alt="Solidity 0.8.19">
  <img src="https://img.shields.io/badge/Hardhat-2-FFF100?logo=hardhat&logoColor=black" alt="Hardhat 2">
  <img src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white" alt="Next.js 16">
  <img src="https://img.shields.io/badge/ethers-6-2535A0?logo=ethereum&logoColor=white" alt="ethers 6">
  <img src="https://img.shields.io/badge/network-Hoodi%20testnet-627EEA?logo=ethereum&logoColor=white" alt="Hoodi testnet">
  <img src="https://img.shields.io/badge/hosted%20on-Vercel-000000?logo=vercel&logoColor=white" alt="Hosted on Vercel">
</p>

<p align="center">
  <a href="https://node-connect-sigma.vercel.app">
    <img src="docs/images/chat.png" width="90%" alt="Chat screen on a desktop: one list of friends and groups with the last message and its time, the open group Weekend trip on the right with disappearing messages set to 1 day, the account name and a 0 TOK balance in the header">
  </a>
</p>

<p align="center"><sub>Last updated: 2027-01-02 &middot; Live on Vercel (free), contracts on the Hoodi testnet &middot; rework in progress (see <a href="#status-and-roadmap">roadmap</a>)</sub></p>

---

## Contents

- [About](#about)
- [Try it live](#try-it-live)
- [Features](#features)
- [Why it exists](#why-it-exists)
- [How it works](#how-it-works)
- [Engineering quality](#engineering-quality)
- [Run it locally](#run-it-locally)
- [Environment variables](#environment-variables)
- [Deployment](#deployment)
- [Status and roadmap](#status-and-roadmap)
- [Credits](#credits)

## About

Most chat apps keep your account and your messages on a company's servers. Node Connect keeps your
identity and friendships in a smart contract instead: your wallet address is your account, a
friendship needs a request and an acceptance recorded on chain, and the public key that encrypts
messages to you is published there. The messages themselves travel through a small backend (Vercel
Functions and a Neon database) that stores only ciphertext. The key is derived in your browser from
one wallet signature, so the server, the database and the chain never see a message in the clear.

Rewards are a real ERC-20 token (TOK) with limits per day. A day with at least 5 messages to a friend
who wrote back can be claimed the next day on the Mine page: the server counts the day's messages,
posts a Merkle root of the pairs to the chain once a day, and the browser solves a small proof of
work and sends one claim transaction.

## Try it live

Open **https://node-connect-sigma.vercel.app** in a browser with the
[MetaMask](https://metamask.io) extension. Creating an account and friend requests cost you
nothing: you sign them and the app's relayer pays the gas. Only claiming a mining reward is your
own transaction, which needs a little Hoodi ETH, free from a faucet such as the
[Google Cloud faucet](https://cloud.google.com/application/web3/faucet/ethereum/hoodi) or the
[PoW faucet](https://hoodi-faucet.pk910.de/). Sending and reading messages costs no gas.

No wallet? Choose **Try a sample chat** on the first screen, or open
[/demo](https://node-connect-sigma.vercel.app/demo). It shows two chats and a group on made-up
data, read only: nothing is sent, signed or stored.

<p align="center">
  <img src="docs/images/sample-chat.png" width="90%" alt="Sample chats page without a wallet: three made-up chats on the left with a note that nothing is sent or signed, the Weekend trip group open on the right, and a disabled message box beside a Chat for real button">
</p>

<p align="center">
  <img src="docs/images/create-account.png" width="90%" alt="Create your account dialog: it says joining costs nothing, MetaMask asks for three signatures and the app pays the network fee">
</p>

Things to try in the first two minutes (use two MetaMask accounts, one per browser profile):

1. **Connect wallet** and approve the network switch: the app adds Hoodi to MetaMask if it is missing.
2. **Create an account** with a username: MetaMask asks you to sign a text that creates your chat
   key, to sign in, and to sign your name and public key. No transaction and no gas.
3. Open **Find people** and send a request; the other account sees it there and accepts.
4. Open the chat, choose **Unlock messages** (two signatures, no gas) and send a message: it shows
   as sending, then lands in the thread. The other side sees it within a few seconds.
5. The next day, open **Mine**: a day with at least 5 messages to a friend who wrote back shows as
   ready; **Mine and claim** solves the proof of work in the browser and sends one transaction.
6. Open the **Leaderboard** to see everyone and their TOK balance.

<table>
  <tr>
    <td width="50%"><img src="docs/images/find-friends.png" alt="Find people page after sending a friend request"><p align="center"><sub>Registered users you can add, with the request state on each row, read from the contract (<a href="#the-contract">how friendships work</a>)</sub></p></td>
    <td width="50%"><img src="docs/images/leaderboard.png" alt="Leaderboard: alice 50 tokens after one claim, bob, carol, dave and erin 0"><p align="center"><sub>Everyone ranked by tokens (<a href="#the-contract">the reward rules</a>)</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/mine.png" alt="Mine page: the balance, yesterday's reward of 50 TOK with a Mine and claim button, and a list of days marked Ready, Skipped with the reason, Claimed plus 50 TOK, and Missed"><p align="center"><sub>Mine: yesterday's claim, and what each earlier day was worth (<a href="#features">how mining works</a>)</sub></p></td>
    <td width="50%" align="center"><img src="docs/images/mine-phone.png" width="50%" alt="The Mine page on a phone"><p align="center"><sub>The same page on a phone</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/unread-badge.png" alt="Alice's chat list before unlocking: Bob's row shows Encrypted message, its time and a badge with one unread message"><p align="center"><sub>An unread count, from message ids only (<a href="#features">how read receipts work</a>)</sub></p></td>
    <td width="50%"><img src="docs/images/seen-receipt.png" alt="Bob's conversation with Alice: his second message shows Seen under it after Alice opened the chat"><p align="center"><sub>Seen appears under the newest message the friend has read</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/safety-number.png" alt="Safety number dialog in Alice's chat with Bob: twelve groups of five digits, with Close and Numbers match buttons"><p align="center"><sub>The number two friends compare to know nobody is between them</sub></p></td>
    <td width="50%"><img src="docs/images/key-changed.png" alt="Alice's chat with Bob after his key changed: a red bar says to compare the safety number, in place of the message box"><p align="center"><sub>A verified friend's key changed: sending stops until it is compared again</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/chats-phone.png" width="49%" alt="Chat list on a phone with a bottom tab bar"> <img src="docs/images/group-chat-phone.png" width="49%" alt="Group chat Weekend trip on a phone, full screen with a back button"><p align="center"><sub>On a phone: the list with a bottom tab bar, and a group conversation (<a href="#features">how groups work</a>)</sub></p></td>
    <td width="50%"><img src="docs/images/group-members.png" alt="Members sheet of Weekend trip: Alice as owner, Bob and Carol each with a Remove button, and a note that removing someone starts a new room key"><p align="center"><sub>The owner's member list; Remove starts a new room key</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/picture.png" alt="Alice's chat with Bob showing a picture Bob sent, a test pattern of three colour bars, under two text messages"><p align="center"><sub>A picture, decrypted in the friend's browser (<a href="#features">how pictures work</a>)</sub></p></td>
    <td width="50%" align="center"><img src="docs/images/picture-phone.png" width="50%" alt="On a phone, a chosen picture waits above the message box with a note that it is encrypted before it leaves, and Remove and Send picture buttons"><p align="center"><sub>The preview before sending, on a phone</sub></p></td>
  </tr>
</table>

<sub>Screenshots: the chat, group and Find people pictures are from the browser test
(`npm run test:e2e`) on 2026-12-23: a production build against a local chain, three mock wallets,
1440x900 and 390x844, and the messages went through the real API and encryption; the safety number
and chat pictures are from the same test on 2026-12-25, with the key changed on the local chain. In the Mine
pictures the list of days is sample data from that test, and the claimed day is set in the local
contract. The Leaderboard picture is older (2026-11-12, a local chain with demo accounts, one real
claim) and shows the previous top bar. The live site shows the same screens for Hoodi accounts; a live
claim waits on the relayer key being set in production. The two picture screenshots are from the
same test on 2027-01-02; the picture in them is a generated test pattern.</sub>

## Features

- **One chat list, phone and desktop**: friends and groups in one list, newest first, with the last message, its
  time and the unread count. Previews are decrypted in the browser after Unlock; until then a row says
  "Encrypted message". `GET /api/reads` returns the newest ciphertext per chat, never text. Phones get a
  bottom tab bar and full-screen conversations.
- **Wallet sign-in**: MetaMask connects the account; the app switches MetaMask to the configured
  network and adds it when missing. The API uses Sign-In with Ethereum (EIP-4361) and an httpOnly cookie.
- **On-chain profiles and friendships**: a username and an encryption public key per address in the
  `Registry` contract; a friendship needs a request and an acceptance, and can be declined, removed
  or blocked.
- **End-to-end encrypted chat**: X25519 keys come from one wallet signature, messages are sealed in
  the browser (NaCl box) and the server stores base64 ciphertext only. The API accepts a message only
  between accepted friends, checked on chain.
- **Safety number**: *Verify* in a chat shows 60 digits made from both addresses and both public keys. Two
  friends compare them in person or on a call; the same digits on both screens mean each holds the
  other's real key. *Numbers match* marks the friend as verified, in that browser only. If a verified
  friend's key later changes on the Registry, the chat warns and stops sending, and the friend is not
  given a group key, until the number is compared again or the mark is removed. Nothing about it goes to
  the server.
- **Group chats**: a friend picks a name and up to 19 friends; the owner's browser makes one random
  room key and locks a copy for each member with the same X25519 keys (the group name travels inside
  the locked copy). Messages are sealed with that room key (NaCl secretbox). The server stores the owner,
  a key version, the locked copies and ciphertext, so it cannot read the name or a message. The owner
  adds friends (they read from then on) and removes members: removal starts a new key version, locked
  only for the people who stay, so the removed member can read nothing sent afterwards. Group messages
  never count toward mining and share the per-minute send limit with direct messages.
- **Unread counts and read receipts**: the friends and groups lists show how many messages from others
  are unread, and a sender sees "Seen" under the newest of their messages the friend has read. The server
  stores one row per person and chat: the id of the last message they have seen (`read_marks`), never any
  content. A mark only moves forward and only to a message the person can see in that chat. A friend's
  receipt is read from that friend's own mark for you, so a third address learns nothing. Groups show
  unread counts only, no per-member receipts, and a removed member stops counting. API: `POST /api/reads`
  and `GET /api/reads` (see `/api/docs`).
- **Pending and failed states**: a message shows at once as sending; if the API refuses it, it stays
  in the thread as not sent with Retry and Discard.
- **Pictures**: send one in a friend or group chat. The browser redraws it (dropping the file's camera and place data), shrinks it to a JPEG of at most 200 KB and encrypts it with the chat's key, so the server stores only ciphertext. It follows the disappearing timer. Limits: 20 pictures a wallet a day and a total storage ceiling.
- **Disappearing messages**: a per-chat timer (off, 1 day, 7 days) that both sides see. Either friend sets
  it for a direct chat, the owner for a group, and it applies to messages sent from then on. An expired
  message leaves the chat at once and its ciphertext is erased when the chat is next read or by the daily job.
  The row saying who wrote to whom and when stays, because mining roots are recomputed from it.
  API: `POST /api/timers`.
- **Installable, with new-message alerts**: the site installs as an app. After Unlock, the chat list offers
  alerts for this browser. The push carries nothing, no sender, chat or content; the notification says only
  "New message" and opens the app. A bell turns them off. On iPhone and iPad they work only once the site is
  added to the Home Screen.
- **Live thread**: the open conversation polls every 4 seconds while the tab is visible.
- **Mining**: the Mine page shows yesterday's claim, solves the proof of work in a Web Worker and sends
  `Mining.claim`; the server builds each day's Merkle tree from message counts (never content) and
  publishes its leaves at `/api/mining/batch` so anyone can recompute the root. A daily Vercel cron
  (`/api/mining/anchor`, 00:10 UTC) posts the root as the relayer.
- **Your days**: below the claim, the Mine page lists your last 14 finished days on which you wrote to
  someone: claimed (with the amount), ready, missed, not posted yet, no reply, too few messages, or
  skipped by the abuse score. A skipped day says what was counted (busiest minute, friends written to,
  replies, account age). `GET /api/mining/history` returns your own counts and dates only: no friend
  address, root or proof.
- **Abuse score**: before a batch is built, every sender gets a score from message metadata only (peak
  messages in one minute, how many of their messages were answered, distinct recipients, account age;
  never ciphertext). A small logistic model, trained by `node scripts/abuse-eval.js --write` on a seeded
  simulated population, flags farming accounts and the batch leaves them out. On five simulated
  populations it never saw (1,899 senders, 399 farming; 2026-11-14) it reached precision 0.992 and
  recall 0.987, against 0.437 and 0.226 for the rule "flag a sender nobody answers"; 3 honest senders
  were flagged. Messaging is never blocked, only the reward.
- **Leaderboard** of every user by TOK balance.
- **Messages and groups API**: documented at `/api/docs` (OpenAPI 3 and Swagger UI).
- **Local chain mode**: the same app runs against a Hardhat node with test accounts.

<p align="center">
  <img src="docs/images/notifications-phone.png" width="32%" alt="Chat list on a phone offering message alerts with a Turn on button">
</p>
<p align="center"><sub>The offer on the chat list, from the browser test on a local chain with demo accounts (2026-12-30)</sub></p>

## Why it exists

It started as a final-year project to learn how a dApp is built end to end: a Solidity contract, its
tests, a deploy to a public testnet and a frontend that talks to it through a wallet. Bringing it up
to date in 2026 (Next.js 16, ethers 6, Hoodi after Holesky was retired, CI) taught the rest: a leaked
deployer key does not stop mattering when the file is deleted, and putting everything on chain makes
every click cost a wallet confirmation and every message public.

## How it works

```mermaid
flowchart LR
    U["Browser + MetaMask<br/>keys, encrypt, decrypt"] --> V
    subgraph Vercel["Vercel (free)"]
        V["Prerendered Next.js pages"]
        F["Vercel Functions<br/>/api: SIWE sign-in, messages"]
    end
    F --> N[("Neon Postgres<br/>nonces, ciphertext only")]
    F -- "areFriends (eth_call)" --> R
    U -- "reads, and signed transactions<br/>for register and friend requests" --> R["Public Hoodi RPC node"]
    R --> C[("Registry, NodeToken<br/>Hoodi testnet")]
```

What happens when you send a message:

```mermaid
sequenceDiagram
    actor A as You
    participant UI as Chat (ChatAppContext)
    participant API as /api/messages
    participant C as Registry (chain)
    participant D as Neon
    A->>UI: type a message, press Enter
    UI->>UI: seal with your secret key and the friend public key
    UI-->>A: bubble shown as sending
    UI->>API: POST recipient, ciphertext (session cookie)
    API->>C: areFriends(you, friend)
    C-->>API: true
    API->>D: store ciphertext
    API-->>UI: 201
    UI->>API: GET thread (every 4 s)
    UI-->>A: opened in the browser, bubble settles
```

Your secret key is never sent anywhere: it is the hash of the signature MetaMask returns for a fixed
text (`lib/client/crypto.js`), so the same wallet rebuilds the same key pair in any browser, and the
public half is written to the `Registry` when you create your account. A message is
`base64(nonce + box)`; the sender and the recipient can both open it, nobody else can.

### The legacy contract

[`contracts/ChatApp.sol`](contracts/ChatApp.sol) was the whole backend of the first version. The site no longer uses it; it stays deployed, verified and tested for reference.

| Call | Who can call it | Effect | Tokens |
|---|---|---|---|
| `createAccount(name)` | an address without an account; the name must not be empty | stores the username | +5 to you |
| `addFriend(address, name)` | a registered user, for another registered user who is not already a friend and not themselves | adds the friendship to both lists | +1 to both |
| `sendMessage(friend, text)` | friends only | appends to the chat keyed by the hash of both addresses | +1 to both |
| `readMessage(friend)` | anyone (`eth_call`) | returns the chat, oldest first | - |
| `getAllAppUser()`, `getMyFriendList()`, `getUsername(address)` | anyone (`eth_call`) | read accounts and friends | - |
| `mineMessageSafe(friend, nonce)` | anyone | +1 when `keccak(chat, last message, nonce)` is below a fixed target; not used by the UI | +1 to the caller |

Tokens are a balance kept inside the contract (`minerReward`), not an ERC-20 token, so they do not
show up in a wallet.

### The contracts the site uses (deployed on Hoodi 2026-10-18)

Four contracts replaced `ChatApp.sol`. The site uses `Registry` (profiles, keys, friendships) and
`NodeToken` (balances) since 2026-10-23; `ChatAnchor` and `Mining` wait for the mining release. All
source is verified on Blockscout.

| Contract | Address | What it does |
|---|---|---|
| `NodeToken` (TOK) | [`0xB560...4553`](https://eth-hoodi.blockscout.com/address/0xB56099a01A9513FA96C7C63A984a9aBDbA644553) | ERC-20, hard cap of 21M, minted only by `Mining`, no admin |
| `Registry` | [`0x97A1...859c`](https://eth-hoodi.blockscout.com/address/0x97A15a25FA954eadbbaFd1289C59E6044E5c859c) | profiles with an encryption key; friend request, accept, decline, remove, block |
| `Forwarder` | [`0xBA00...64cE`](https://eth-hoodi.blockscout.com/address/0xBA00431df9A98A756ece5400CeC44c9569E164cE) | OpenZeppelin ERC-2771 forwarder: a user signs joining and friend requests, the relayer sends them through `/api/relay` and pays the gas |
| `ChatAnchor` | [`0x7604...f4cF`](https://eth-hoodi.blockscout.com/address/0x7604755AeA3D48b90F6b585bCD8333AF7Dbff4cF) | daily epochs; the relayer posts one Merkle root of activity per finished epoch |
| `Mining` | [`0xc264...235D`](https://eth-hoodi.blockscout.com/address/0xc2646860b9735b63aF4cFE237059B7fb210a235D) | claim TOK with a Merkle proof of activity plus a proof-of-work nonce |

Mining rules: at least 5 messages to one accepted friend in the epoch; the nonce hash covers the
caller, so nobody can reuse another's work; one claim per user per epoch and at most 100 per epoch;
accounts must be a day old; 50 TOK per claim, halved every 90 epochs; the target retargets from the
previous epoch's claims (aim: 10) within a factor of 16; only the epoch just ended is claimable;
every failure reverts. Deployer and relayer are separate wallets (addresses in
[`deployments/hoodi.json`](deployments/hoodi.json)); the relayer is trusted to post true roots
until the batch is published for recomputation (iteration 2).

### Tech stack

| Layer | Technology |
|---|---|
| Smart contract | Solidity 0.8.19, Hardhat 2 (compile, local node, tests, deploy) |
| Frontend | Next.js 16 (pages router), React 18, CSS Modules, tweetnacl for the encryption |
| Backend | Vercel Functions (Next.js `pages/api`), Sign-In with Ethereum (`siwe`), httpOnly cookie sessions (`iron-session`), Neon Postgres (`@neondatabase/serverless`), OpenAPI 3 with Swagger UI |
| Chain access | ethers 6: reads through the public RPC, transactions through MetaMask (`BrowserProvider`); the server reads friendships with a `JsonRpcProvider` |
| Network | Ethereum Hoodi testnet (chain 560048); a local Hardhat node (chain 1337) for development |
| Tests and checks | Hardhat tests (Mocha, Chai), API tests (`node:test`), a browser test (Playwright on a local chain with two mock wallets), ESLint (Next.js rules), an ABI freshness check, crypto round-trip tests |
| CI and hosting | GitHub Actions (CI on every push, daily uptime check), Vercel Hobby |
| Local setup | Node 22 pinned with mise |

### Design decisions

1. **Identity on chain, messages off chain.** Friendships and public keys need to be tamper-proof and
   readable by anyone, so they live in `Registry`; message text would be public and costs gas on
   chain, so it goes through the API as ciphertext. Trade-off: the server can drop or delay a message
   and sees who talks to whom and when; it cannot read one.
2. **Keys from a wallet signature, not stored.** Nothing secret is saved in a browser or on a server;
   the price is a signature prompt per page load before messages open. The app compares the derived
   public key with the one registered and refuses to continue if they differ (a wallet that signs the
   same text differently each time would otherwise lock you out silently).
3. **The server checks friendships on chain.** One `areFriends` read per send, a positive answer
   cached for 60 seconds. A failed read answers 503 and stores nothing; a stale yes lasts at most a
   minute after a friendship ends.
4. **Polling, not websockets.** Vercel Functions cannot hold a socket open on the free plan; a
   4 second poll while the tab is visible is enough for a chat of this size.
5. **Configuration is checked in one place at build time.** `Context/config.js` stops the build when
   a contract address, the start block or the network is missing or malformed.
6. **The contract ABIs are checked-in files, kept fresh by CI.** The frontend imports
   `Context/Registry.json` and `Context/NodeToken.json`; CI fails when they differ from the compiled
   contracts.

<details>
<summary><strong>Project structure</strong></summary>

```
contracts/                 Registry, NodeToken, ChatAnchor, Mining; ChatApp.sol is the legacy version
test/                      contract tests (Hardhat)
scripts/deploy.js          deploys the contracts; export-abi.js copies the ABIs to Context/
lib/client/crypto.js       key derivation, encrypt, decrypt and the safety number (browser and Node)
lib/client/verified.js     the friends whose key was compared, kept in this browser
lib/server/                the API: sign-in, messages, chain reader, Neon store, OpenAPI
api-tests/                 API and crypto tests (node:test)
Context/config.js          reads and checks every environment variable (the only place that does)
Context/networks.js        networks MetaMask can be switched to (hoodi, sepolia, localhost)
Context/ChatAppContext.js  app state: profiles and friendships from the Registry, keys, session, thread
Utils/apiFeature.js        MetaMask connection, contract instances, event reads
Utils/chatApi.js           calls to /api (sign-in, send, read)
Components/                NavBar, Avatar, AccountDialog, EmptyState, Notice, Spinner
pages/                     / (chat), /alluser (find people and requests), /leaderboard, /api
.github/workflows/         ci.yml (lint, tests, ABI check, build), uptime.yml (daily)
```

</details>

## Engineering quality

| Area | What is in place |
|---|---|
| Tests | 50 Hardhat tests (2026-11-10, one is an end-to-end claim); on 2026-10-18 49 passed: the 9 of `ChatApp`, plus the rework contracts (claim, replay, binding to the sender, cap, retarget, halving, every revert; registry and anchor rules; token cap and minter) |
| CI | GitHub Actions on every push: ESLint, the contract tests, Slither (0 findings, the timestamp detector excluded because epochs are time-based), a check that `Context/Registry.json` and `Context/NodeToken.json` match the compiled contracts, and the production build |
| Uptime | A daily workflow requests `/`, `/alluser` and `/leaderboard` on the live site and fails unless each answers 200 with the app |
| API | Sign-In with Ethereum (EIP-4361): single-use nonces that expire in 5 minutes, message domain and chain checked, session in an httpOnly SameSite=Lax cookie; the messages API accepts only base64 ciphertext, caps it at 4096 characters and rate limits 30 messages per minute per address; every response carries a request id and JSON logs hold no message content. every send is checked against the Registry (403 for a non-friend, 503 when the chain cannot be read); 17 API tests pass against Neon and 26 tests (API plus 6 crypto) against the in-memory store (2026-10-23) |
| Security | No secrets in the frontend (only public `NEXT_PUBLIC_` values); the deployer key lives only in a local `.env`; security headers from `vercel.json` (`nosniff`, `DENY` framing, referrer and permissions policies) |
| Measured | Lighthouse on the live site, 2026-10-12 (mobile / desktop): performance 89-90 / 99, accessibility 100 / 100, best practices 100 / 100, SEO 100 / 100 |
| Dependencies | `npm audit --omit=dev` (what ships to the browser) reports no vulnerabilities; the remaining findings are in Hardhat's development toolchain |

Run them:

```bash
npm run lint      # ESLint
npm test          # contract tests
npm run test:api  # API tests (add STORE=neon DATABASE_URL=... to run against Neon)
npm run test:e2e  # browser test: local chain, mock wallets, friends, a message, the safety number, then a three-person group with a removal (needs Chrome)
npm run slither   # static analysis (pip install slither-analyzer solc-select)
npm run build     # production build
```

## Run it locally

Works on Windows (Git Bash), macOS and Linux. You need **Git**, **Node 22** (pinned in `mise.toml`;
[mise](https://mise.jdx.dev) installs it) and the **MetaMask** browser extension.

```bash
git clone https://github.com/A-RYAN-1/node-connect.git
cd node-connect
mise install            # skip if you manage Node another way
npm ci
cp .env.example .env    # the defaults point at the public Hoodi contract
npm run dev
```

Open `http://localhost:3000`, connect MetaMask and approve the switch to Hoodi. Writes need a little
Hoodi ETH from a faucet (see [Try it live](#try-it-live)).

**On a local chain** (no testnet ETH, no MetaMask warning):

```bash
npm run node            # terminal 1: Hardhat node on http://127.0.0.1:8545 with funded test accounts
npm run deploy-local    # terminal 2: deploys the contract and prints its address
```

In `.env`, set `NEXT_PUBLIC_REGISTRY_ADDRESS` and `NEXT_PUBLIC_TOKEN_ADDRESS` to the printed addresses, `NEXT_PUBLIC_REGISTRY_START_BLOCK=0` and `NEXT_PUBLIC_NETWORK=localhost`,
run `npm run dev`, and import one of the test accounts `npm run node` prints into MetaMask. Those
accounts and keys are public and only for the local chain.

<details>
<summary><strong>Deploy your own contract to Hoodi</strong></summary>

1. Create a fresh MetaMask account that will only ever hold testnet ETH, and fund it from a Hoodi
   faucet.
2. Put its private key in `.env` as `DEPLOYER_PRIVATE_KEY` (optionally an Alchemy or Infura URL as
   `HOODI_RPC_URL`).
3. Run `npm run deploy` and set `NEXT_PUBLIC_REGISTRY_ADDRESS`, `NEXT_PUBLIC_TOKEN_ADDRESS` and `NEXT_PUBLIC_REGISTRY_START_BLOCK` to what it prints.
4. If you changed a contract, run `npm run abi` so the frontend uses the new ABI.

</details>

<details>
<summary><strong>Troubleshooting</strong></summary>

- **The build stops with a config error.** `Context/config.js` checks the variables; copy
  `.env.example` to `.env` (or set them on the host) and build again.
- **MetaMask shows the wrong network.** Click Connect Wallet again and approve the network switch.
- **A transaction fails with "insufficient funds".** The account needs a little Hoodi ETH.
- **Local chain: MetaMask reports a nonce error after restarting `npm run node`.** The chain was
  reset; in MetaMask, Settings, Advanced, clear the activity data for that account.
- **`npm ci` fails on Node 18 or 20.** The project needs Node 22 (`mise install`).

</details>

## Environment variables

All of them are listed with comments in [`.env.example`](.env.example).

| Variable | What it is | Needed |
|---|---|---|
| `NEXT_PUBLIC_REGISTRY_ADDRESS`, `NEXT_PUBLIC_TOKEN_ADDRESS` | Addresses of the deployed `Registry` and `NodeToken` contracts. Public. | app (build time) |
| `NEXT_PUBLIC_REGISTRY_START_BLOCK` | Block the Registry was deployed in; event reads start there. Public. | app (build time) |
| `NEXT_PUBLIC_NETWORK` | Network MetaMask is switched to: `hoodi`, `sepolia` or `localhost` (`Context/networks.js`). Public. | app (build time) |
| `HOODI_RPC_URL` | Hoodi RPC URL; defaults to the free public node | `npm run deploy`, optional |
| `DEPLOYER_PRIVATE_KEY` | Key of a testnet-only deployer wallet. Secret: only in your local `.env`, never on the host | `npm run deploy` |
| `NEXT_PUBLIC_MINING_ADDRESS` | Address of the deployed `Mining` contract. Public. | app (build time) |
| `DATABASE_URL` | Neon Postgres connection string. Secret. | API, `npm run db:migrate` |
| `RELAYER_PRIVATE_KEY` | Key of the relayer wallet that posts each day's root to `ChatAnchor`. Secret: host secret store only. | anchor job |
| `CRON_SECRET`, `BATCH_BASE_URL` | Bearer secret the daily job sends to `/api/mining/anchor`, and the site's origin written into each anchor. | anchor job |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push key pair (`npx web-push generate-vapid-keys`) and an optional contact address. Without the pair, alerts are off. | API |
| `SESSION_SECRET` | 32+ random characters encrypting the session cookie. Secret. | API |
| `SIWE_ALLOWED_DOMAINS` | Host(s) a sign-in message may name, for example `node-connect-sigma.vercel.app` | API (required in production) |
| `SIWE_CHAIN_ID`, `MESSAGES_PER_MINUTE`, `REGISTRY_ADDRESS`, `HOODI_RPC_URL` | Optional overrides (defaults: 560048, 30, the Registry in `deployments/hoodi.json`, the public node); the API uses the last two to check friendships | API, optional |

`NEXT_PUBLIC_` values are compiled into the public JavaScript, so they must never hold a secret.
Never commit a real `.env` file; only `.env.example` is tracked.

## Deployment

The site and its API run on Vercel's free Hobby plan (pages are prerendered, `pages/api` becomes Vercel Functions), with the messages in a free Neon Postgres database; the contracts live on the Hoodi testnet (addresses above).

| Part | Where it runs | How it deploys | Variables it needs |
|---|---|---|---|
| Website | Vercel Hobby (free), https://node-connect-sigma.vercel.app | automatically on every push to `main` (Vercel Git integration; checked 2026-10-16) | `NEXT_PUBLIC_REGISTRY_ADDRESS`, `NEXT_PUBLIC_TOKEN_ADDRESS`, `NEXT_PUBLIC_REGISTRY_START_BLOCK`, `NEXT_PUBLIC_NETWORK`, `DATABASE_URL`, `SESSION_SECRET`, `SIWE_ALLOWED_DOMAINS` (Production and Preview) |
| Contract | Hoodi testnet | by hand, `npm run deploy` from a local `.env`; never from CI | `DEPLOYER_PRIVATE_KEY`, optional `HOODI_RPC_URL` (local only) |

What a visitor notices (checked 2026-10-16): the site itself has no cold start; every write waits for
a Hoodi block and needs test ETH from a faucet; the public RPC node is shared and can be slow at
times.

<details>
<summary><strong>Host your own copy on Vercel</strong></summary>

1. Import the repository in Vercel (framework: Next.js, no root directory).
2. Create a free Neon database (Vercel Storage), run `npm run db:migrate` once with its `DATABASE_URL`,
   and set `NEXT_PUBLIC_REGISTRY_ADDRESS`, `NEXT_PUBLIC_TOKEN_ADDRESS`, `NEXT_PUBLIC_REGISTRY_START_BLOCK`, `NEXT_PUBLIC_NETWORK`, `DATABASE_URL`, `SESSION_SECRET` and
   `SIWE_ALLOWED_DOMAINS` in the project's Environment Variables for Production and Preview.
3. Deploy. `vercel.json` adds the security headers; `.vercelignore` keeps env files and build output
   out of CLI uploads.

</details>

## Status and roadmap

**Reached:** production baseline on 2026-10-12 (Next.js 16 and ethers 6, contract tests, lint and
build in CI, checked configuration, security headers, a daily uptime check, the Lighthouse scores
above), and auto-deploy on push since 2026-10-16. Checked by hand on the live site on 2026-10-13:
adding a friend and sending a message on Hoodi.

**Live check, 2026-10-23 (PR #4 on production):** two throwaway wallets registered with their chat keys on the Registry, sent a friend request and accepted it; sending was refused with 403 before the request and after it, stored (201) after the acceptance; the friend opened the message, replied, and both sides decrypted the full history after a reload; a third signed-in address read an empty thread and was refused (403) when sending. The Neon `messages` table held two rows, both base64 with no plaintext, and they were deleted afterwards. The profiles `nc-live-A` and `nc-live-B` remain on chain and show in Find people.

**Live check, 2026-12-23 (PR #14 on production):** the five pages load at 1440 and 390 px with no sideways scrolling; a throwaway wallet signed in and read its chat list data (empty, from Neon); signed out, the same call answers 401. The mining history (PR #16) answered the same way: 200 with no days for the new wallet, 401 signed out; a day with messages was checked by the tests only. A conversation between two accounts was not run on the live site for this release.

**Live check, 2027-01-02 (PR #28 on production):** one throwaway wallet stored an encrypted picture (150,000 test bytes, 266,752 characters sealed) for a friend, who fetched it and decrypted the same bytes; a third wallet got 404 and a signed-out request 401. The upload went through the real API; the attach and viewer screens were not clicked on the live site.

**Known limitations**

- Pictures: still images only, sent as JPEG of at most 200 KB, so fine detail is lost. A picture in a chat with no disappearing timer stays stored, counting towards the total ceiling. The server sees who sent a picture to which chat, when and how large it is.
- The server sees who messages whom and when, and can drop a message; it cannot read one. Losing
  the wallet means losing the key: old messages cannot be opened again.
- The safety number protects friends who compared it. A key that changes for someone never verified gives no
  warning, and the marks do not follow you to another browser.
- Opening messages needs a signature per page load (the key is not stored anywhere).
- Alerts: on 2026-12-30 a live send reached the push service (a made-up address was rejected and removed);
  delivery to a real phone or desktop has not been checked. The server now also stores one push address
  per browser that asked, tied to the wallet.
- Groups: only the owner changes the members, a group cannot be renamed or deleted, and a member
  removed from a group keeps whatever they already decrypted. A member added later reads from the key
  version they were added to, not the older history. The server sees who is in a group and when
  members post. Read marks add a further piece of metadata: the server knows when each person last read a chat, by message id. Checked only with the API tests (12 on groups, passing on Neon and in memory, 2026-11-19)
  and the browser test. On the live site (2026-11-19) a throwaway wallet signed in, listed its groups
  (an empty list from Neon) and was refused 403 when naming a non-friend; a full group with several
  wallets was not run there because it needs friendships on Hoodi, which cost gas.
- Rewards: the relayer is trusted to post true roots; the batch behind each root is public, so a wrong
  one can be shown, but the contract cannot check it. A claim needs an account at least a day old and
  can only be made the day after the activity.
- The abuse score is measured only on simulated accounts whose behaviour I wrote, so the numbers show it separates those shapes, not real users. A new honest account that sends several messages inside one minute to one friend can be flagged and earn nothing that day. The weights in `lib/server/abuseModel.json` are frozen: retraining changes which senders are flagged, so past batches would no longer recompute to their anchored roots.
- Joining and friend requests are paid by one relayer wallet with testnet ETH, capped at 10 a day
  per wallet and 200 a day in total. When it is empty or the cap is reached, they wait until it is
  topped up or the next day. Claiming a reward is still the user's own transaction.
- Friend and user lists are rebuilt from contract events and one read per user on every load; fine
  for a demo-sized network, not for thousands of users.
- The browser test uses mock wallets, not MetaMask. The encrypted flow was checked on the live site on 2026-10-23 through the real API with two throwaway wallets (see Status); the MetaMask screens themselves were not clicked through.

**Planned: the rework** (agreed 2026-10-13; each step merged and deployed before the next)

- [x] Contracts and tests (done 2026-10-18, deployed and verified from a fresh wallet; the site switches in a later step): an OpenZeppelin ERC-20 token (TOK) with a hard cap, a registry with
      friend requests (request, accept, decline, remove, block), deployed and verified from a fresh
      wallet, which should also end the MetaMask warning
- [x] Backend on Vercel Functions and Neon (built 2026-10-23): Sign-In with Ethereum, a messages API that
      stores only ciphertext, OpenAPI at `/api/openapi.json` and Swagger UI at `/api/docs`; the chat UI
      is used by the chat UI since the encrypted-chat release. Still to do: the scheduled job that anchors each day's message hashes on chain
- [x] End-to-end encrypted chats (keys derived from one wallet signature) and the chat UI wired to the API with
      sending, failed and retry states (merged and live 2026-10-23, PR #4)
- [x] Real token mining: proof of activity plus proof of work, one claim per user per day, bound to
      the sender, with retargeting and halving; mined in a Web Worker (built 2026-11-10: server batches,
      daily anchor job, Mine page; 50 Hardhat tests including an end-to-end claim, 30 API tests)
- [x] Abuse score from message metadata, measured on simulated farming accounts, applied to the mining batch (built 2026-11-14; 35 API tests)
- [x] Group chats with a shared room key locked per member, owner adds and removes, new key on removal
      (built 2026-11-19: 12 API tests on groups, browser test with three wallets)
- [x] Unread counts and read receipts as metadata only (built 2026-11-24: 7 API tests, passing in memory and on Neon)
- [x] Joining and friend requests without gas: signed by you, relayed and paid by the app (built 2026-12-29: 2 contract tests, 5 API tests, browser test)
- [x] Mining page with your past days and the reason a day paid nothing (built 2026-12-23: 60 API tests in memory, browser test)
- [x] Safety number, a verified mark and a warning when a verified key changes (built 2026-12-25: 6 unit tests, browser test
      with a key changed on the local chain)
- [x] Installable app with new-message alerts that carry no content (built 2026-12-30: API tests, browser test)
- [x] Encrypted picture sharing (built 2027-01-02: 4 API tests, browser test)
- [ ] Production checks again (Slither in CI, API tests, Lighthouse), then this README

## Credits

Built by **Aryan Deshmukh** ([A-RYAN-1](https://github.com/A-RYAN-1)): the contract, its tests, the
frontend, and the 2026 upgrade (Hoodi, Next.js 16, ethers 6, CI, deployment).
[RealFalseGod](https://github.com/RealFalseGod) contributed the leaderboard page and the token
balance in the header (October 2025).
