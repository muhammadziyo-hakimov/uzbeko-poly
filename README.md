# Mahalla Maydoni

A private online 3D property-trading board game for 2–6 friends, set in Uzbekistan's craft districts.
You open a carved walnut box on a courtyard table at dusk. Four photo-based figures of you and your
friends take a seat on the benches of a small choyxona, then walk to Caravan Gate. From there you
play a full game, from the first dice roll until only one player is still solvent.

- **Client:** TypeScript, React 19, Three.js with React Three Fiber, bundled with esbuild.
- **Server:** Node.js with Socket.IO and Express. The server is authoritative.
- **Storage:** SQLite (`node:sqlite`) on disk. The match is saved after every committed action.
- **Assets:** No external downloads at runtime. Fonts (Fraunces, Manrope; OFL) are bundled.
  Textures are painted in code, sounds are synthesised in code, and figures are built in code.

## Run it

Requires **Node.js 22.18 or newer**. It was tested on Node 26.

```powershell
npm install
npm run build      # bundle the client into dist/client
npm start          # http://localhost:3000  (game + realtime endpoint on one origin)
```

| Command | What it does |
|---|---|
| `npm run dev` | Rebuilds the client on change and restarts the server on change (port 3000) |
| `npm test` | Rules-engine and computer-player tests: 104 tests with deterministic dice and decks |
| `npm run typecheck` | TypeScript check |
| `npm run acceptance` | Four-browser acceptance session. Needs `npm run build` and an installed Chrome. Starts its own server on port 3210 |

Configuration lives in environment variables. See `.env.example`. Copy it to `.env` and `npm start` reads it.
The main setting is `DATA_DIR`, the folder that holds `mahalla.db`.

> Vite is not used because it refuses to run from a folder whose path contains `#`, like this one.
> esbuild does the same job here.

## Invite your friends

1. Open the game and click **Create private table**.
2. Click **Copy invite link** and send the link (`…/r/ABC123`) to your friends. They can also open
   the home page and type the 6-character code under **Join with code**.
3. Everyone picks a nickname and a piece. Friend 1–4 follow the order of your four photos. The
   teapot and carved rook are for extra guests. Each piece can be reserved by only one seat.
4. Friends press **I'm ready**. The host presses **Start the game**.

**Computer players.** The host can press **Add computer** in the lobby to fill any empty seat (one
person plus up to five computers, or mixed with friends). Computers are always ready, play their own
turns after the animations, bid in auctions and answer trade offers. They see only the board and
their own cash. The host removes one with **Remove**.

How they play (`src/server/bot.ts`):
- They keep enough cash for the worst rent 2–12 spaces ahead.
- They value deeds that complete their own set or block yours.
- They build evenly, rushing every set to level 3 (they mortgage spare deeds to do it).
- They take a bank loan before selling buildings.
- They offer set-for-set swaps, asking a person only once.

In 1,000 simulated games, two of these computers beat two of the previous simple ones about 57% of
the time.

**Pause.** During a game the host can press **Pause**. This stops every clock and the computers until
the host presses **Resume**.

No accounts are needed. Each browser keeps a private reconnect key, separate from the invite link.
Refreshing or briefly losing the connection brings you back to the same seat, money and pending
decision. People who open the link after the game has started can watch but cannot take a seat.

## Moving the view

The camera is free at all times:

| Action | Mouse | Touch | Keyboard |
|---|---|---|---|
| Turn and tilt | drag | one finger | arrow keys |
| Zoom | scroll wheel | pinch | `+` / `-` |
| Move sideways | right-drag | two fingers | — |
| Back to the default view | **Reset view** button | **Reset view** button | `0` |

The game moves the camera only at the opening, when the game starts or returns to the lobby, when
the window is resized or turned, and when you press **Reset view**. The default view is measured so
the whole board fits beside the menus. You can also click any space, or pick it from **Spaces**, to
read its card without moving the camera.

## Deploy to a public HTTPS host

The game needs **one always-on server**, **WebSockets** and a **persistent disk** for SQLite.
Serverless platforms that do not keep a disk between requests, such as Vercel functions, are not a
good fit. A `Dockerfile` is included.

### AWS Lightsail (current home: https://15-134-174-75.sslip.io)

The game runs on one AWS Lightsail server ($7/month plan, 1 GB RAM, Ubuntu 24.04) in Sydney
(`ap-southeast-2`, the only Region this AWS project may use). Node.js runs the game as the systemd
service `mahalla`, and Caddy terminates HTTPS with a free automatic certificate. Saved games are in
`/var/lib/mahalla` on the server's disk. The fixed address is `15.134.174.75` (Lightsail static IP
`mahalla-maydoni-ip`).

To publish changes, sign in once with `aws login`, then run:

```powershell
npm run deploy:aws
```

This command:
1. opens SSH only to your current IP;
2. fetches a short-lived login key from Lightsail;
3. builds the game, uploads it and installs it;
4. writes the HTTPS settings;
5. restarts the game and checks the public site.

**Your own domain.** The free name `15-134-174-75.sslip.io` comes from sslip.io, a free public
service that turns an IP address into a domain name. To use a domain you own instead:
1. At your domain registrar, add an **A record** that points the name (for example
   `play.yourdomain.com`) to `15.134.174.75`.
2. Wait a few minutes for the record to spread.
3. Run the deploy with your domain:

   ```powershell
   $env:DOMAIN = 'play.yourdomain.com'; npm run deploy:aws
   ```

   Caddy fetches the HTTPS certificate for it automatically.

The free AWS plan cannot buy domains. Upgrade the plan in AWS Settings, or buy the domain from
another registrar.

### Fly.io (alternative)

The files are ready (`fly.toml`, `Dockerfile`). You need your own Fly account. Windows: install the
tool with `winget install --id Fly-io.flyctl`; it is then called `flyctl`.

```powershell
flyctl auth login
flyctl apps create <your-app-name>                # and put the same name in fly.toml
flyctl volumes create mahalla_data --region fra --size 1 -a <your-app-name>
flyctl deploy --remote-only --ha=false            # --ha=false: the game must run as ONE server
```

To publish later changes, run `flyctl deploy --remote-only --ha=false` again from this folder.
Saved games stay on the volume.

### Render

Push this folder to a Git repository. In Render choose **New → Blueprint** and point it at the
repository. `render.yaml` creates a Docker web service with a 1 GB disk mounted at `/data`.
Disks need a paid instance.

### Any VPS with Docker

```powershell
docker build -t mahalla .
docker run -d -p 80:8080 -v mahalla-data:/data --restart unless-stopped mahalla
```

Put HTTPS in front of it, for example with Caddy: `caddy reverse-proxy --from your.domain --to :80`.

After deploying, open the site in two different browsers or devices and join the same table by
invite. That confirms WebSockets work through your host.

## How the game is built

```
src/shared/   board.ts (48 spaces, deeds, money, loans), cards.ts, pieces.ts, engine.ts (pure rules), timing.ts, protocol.ts
src/server/   index.ts (HTTP + Socket.IO), rooms.ts (validation, timers, persistence), db.ts (SQLite)
src/client/   ui/ (HTML HUD), three/ (3D world, figures, landmarks, board painter), net.ts, store.ts
tests/        rules tests (node:test)
e2e/          acceptance.mjs (4 browser contexts), order.mjs (on-screen order), clipped.mjs (no cut-off text), smoke.mjs, shots.mjs
assets/figures/  optional replacement .glb figures (see README there)
```

- **Authoritative server.** Clients send only intentions. The server checks seat, phase, turn and
  resources. It rolls the dice, shuffles the decks and runs the timers. Then it saves the new state
  and broadcasts it with a sequence number.
  - Every intention carries a unique action ID, so replayed requests are ignored.
  - Turn-flow actions must match the latest sequence number, so double clicks are dropped.
  - Late bids are rejected by deadline and by phase.
  - The deck order and the random-number state are never sent to browsers.
- **Auctions** open at half the printed price; each later bid must beat the high bid.
- **Timers.** Turn 45 s, purchase 30 s (then auction), auction 15 s after the last higher bid,
  debt 90 s, trade offer 45 s.
  - Idle turns roll automatically.
  - Idle management phases end automatically.
  - An expired debt timer sells and mortgages in a fixed order, then settles or declares
    bankruptcy.
  - If everyone disconnects, the timers pause with their remaining time saved. After a server
    restart, rooms load paused and resume when a seated player returns.
- **Money** is stored in whole units of 1,000 soʻm and multiplied once for display, so 670 is
  shown as `670,000 soʻm`. Everyone starts with 670,000 soʻm.
- **Private balances.** The server sends each browser its own cash only. Other players' cash
  is hidden until the game is over. Spectators see no balances.
- **The board** has 48 spaces in 11 districts. Nukus (2 spaces), Fargʻona (3) and Namangan (3)
  are new. Corners are 00 Caravan Gate, 12 Customs, 24 Choyxona Break and 36 Report to Customs.
- **Bank loans.** On your turn, or while you owe money, you can borrow 10,000–300,000 soʻm.
  - At most 2 loans per game, one at a time.
  - You choose 1–3 laps and repay the loan + 5% per lap. A lap ends when your piece comes back
    round to the space where you borrowed. A jump to Customs does not count as walking.
  - If the loan is still open when the last lap ends, the bank collects the loan + 50%: first
    your cash, then your cheapest deeds. Buildings on a deed's set are sold at half price first.
    When a deed is worth more than what is left to pay, the bank pays you the change.
  - If cash and deeds are not enough, you are bankrupt and your deeds return to the bank.
- **Order on screen.** Each update plays in order: the dice roll, then the piece walks space by
  space, then any card is shown, then money, deeds and the turn change appear. The action buttons
  wait until this is finished, and the server adds the same time to the decision timer.

## The figures

Friends 1–4 are hand-authored, parameterised sculpts. Face, ears, eyes, brows, nose, lips and hair
are all real geometry, not a photo on a pawn. I tuned them by eye from the four reference photos:

- **Friend 1:** curls and browline glasses
- **Friend 2:** side-swept black fringe and a rose
- **Friend 3:** curtain fringe and a double-breasted suit
- **Friend 4:** short crop and a burgundy polo

Each wears a different outfit colour with a small atlas or suzani textile accent. Each stands on a
glazed base with its own engraved symbol: star, diamond, triangle or hexagon. The guest pieces use
ring and square.

They are stylised keepsakes, not scans. **The photos are not stored anywhere in this project**,
and they were not uploaded to any service.

To check likeness, open the lobby or the home page and use **Meet the figures**. There you can
rotate each figure, zoom to the face, and pick a photo from your own device to compare side by
side. That photo stays in your browser only.

To swap a figure for a professionally made model, follow `assets/figures/README.md`. You drop a
`.glb` file into the folder and add one line to `manifest.json`.
