# Voicechat

A private voice, chat and screen-share app for a small group of friends: invite-only accounts, rooms with a
text channel and a voice channel, and screen sharing with audio where the platform allows it.

Web app (React + Vite) and server (Node + Fastify, SQLite) in TypeScript. Voice, video and screen sharing run
on a self-hosted [LiveKit](https://livekit.io) server.

## Run it

You need **Docker** (Docker Desktop on Windows and macOS) and **Node.js 22 or newer** (only for the one-time
setup script).

```sh
cd voicechat
node scripts/init-env.mjs        # once: creates .env with fresh random secrets
docker compose up --build        # starts LiveKit and the app server
```

The first start prints a one-time link to create the admin account:

```
========================================================================
  No accounts yet. Open this link to create the admin account (valid 24 hours, one use):

  http://localhost:8080/invite/ZC8901LAebUsO_Ln9tE5Bg
```

Open it, pick a username and password, and you are in. Missed it? `docker compose logs server`
shows it again. Restarting before you use it prints a new one. Then:

1. Open **Admin** (bottom left) and create a room, e.g. "General". "Add everyone" is ticked by default.
2. Create an invite link (next section) for a friend.

Stop with `Ctrl+C` or `docker compose down`. Your data lives in a Docker volume and survives restarts;
`docker compose down -v` deletes it (all accounts, rooms and messages).

## Invite a friend

**Admin → Invites**: choose how long the link works (1 hour to 30 days), how many accounts it may create
(single-use by default) and which rooms the new account joins, then **Create invite link** and send it.
The link is shown only once. The server keeps just a hash of it. You can revoke it until it is used.

From a terminal instead: `docker compose exec server node server/dist/cli.js create-invite --hours 72`
(add `--admin` for another admin; then add them to rooms in the Admin page).

Your friend must be able to reach the server. On your home network, see [Two devices](#two-devices-on-your-network).
Over the internet, see [Hosting it for friends](#hosting-it-for-friends).

## Testing each milestone

Each user needs their own browser session. A normal window plus a **private/incognito window** gives you
two. For a third, use a second browser (Chrome plus Edge) or a second Chrome profile. Two incognito
windows share their cookies, so they count as one.

### (a) Accounts and invites

1. Create the admin account from the printed link.
2. Admin → Invites → **Create invite link**. Open it in a private window and create a second account.
3. Open the same link again: it says _Invite not valid_ (single-use).
4. Admin → Invites shows it as _used_. Create another and **Revoke** it: it stops working.
5. Log out and back in. A wrong password says _Wrong username or password_; after ten login attempts in a
   minute from one address, further attempts are refused until the minute is up.

### (b) Rooms and text chat

1. Admin → Rooms → create "General" with _Add everyone_. Both windows show it in the room list.
2. Type in one window: the other gets it instantly. Shift+Enter makes a new line, links are clickable.
3. Reload: history is still there. Scroll up in a long chat to load older messages.
4. The right column shows who is online. Close one window: the other sees them go offline.
5. Admin → Rooms → _Members_ → untick the second user: the room disappears from their list at once,
   and they can no longer read or post in it.

### (c) Voice

**Two windows on one computer (use headphones, or you will hear echo):**

1. In both windows open the same room and press **Join voice**. Allow the microphone.
2. Each window lists both people under _Voice_. Speaking puts a green ring on your avatar in both windows.
3. **Mute** (microphone button, bottom left): the other window shows a crossed-out microphone next to you.
   **Deafen** (headphones button): you hear nothing and are muted; the other window shows it.
4. Click the other person's name: a volume slider, 0–200%, remembered per person in this browser.
5. **Voice settings** (sliders button): pick microphone and speakers. The green bar shows your microphone level.
6. Before joining, the right column and the room list already show who is in voice.

To test without a real microphone, start Chrome with
`--use-fake-device-for-media-stream`: it plays a beep as your "voice".

<a id="two-devices-on-your-network"></a>
**Two devices on your network (e.g. your PC and a laptop):**

1. Find your computer's LAN address (Windows: `ipconfig`, look for IPv4, e.g. `192.168.1.20`).
2. In `.env` set `LIVEKIT_NODE_IP=192.168.1.20` and `PUBLIC_URL=http://192.168.1.20:8080`, then
   `docker compose up -d` again.
3. Allow these through your firewall (Windows asks the first time): TCP 8080, 7880, 7881 and UDP 7882.
4. On the other device open `http://192.168.1.20:8080`.
5. Browsers only allow the microphone and screen capture on `localhost` or HTTPS. For this test, on the
   **other device** open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add `http://192.168.1.20:8080`,
   enable it and relaunch Chrome. (Only for testing at home; a real deployment uses HTTPS.)

### (d) Screen sharing

1. Three sessions (see above) join voice in the same room.
2. In one, press the **screen** button (bottom left) and pick a screen, window or tab. Tick _Share audio_ /
   _Share system audio_ if the browser offers it.
3. The others see "_… is sharing their screen_". Press **Watch** in both: two people watching at once.
   Hover the video for stream volume, fullscreen (or double-click) and _Stop watching_.
4. Voice settings → _When I share my screen, favour_: smooth motion (games, 30 fps) or sharp detail
   (text, 15 fps). Takes effect on your next share.

Screen-share audio depends on the platform: Chrome/Edge on **Windows** can send the whole computer's sound;
on **macOS and Linux** only a browser tab's sound; Firefox and Safari send no audio. The share button's
tooltip tells you which applies.

## Hosting it for friends

To let friends join from anywhere, run it on a machine with a public IP address, usually a small cloud
server (Linux with Docker; 2 GB of memory is plenty). [Caddy](https://caddyserver.com) sits in front and gets
free HTTPS certificates by itself. Browsers require HTTPS for the microphone and screen capture.

Upload bandwidth matters more than CPU: everyone in voice receives everyone else's voice (about 50–75 kbit/s
each), and every viewer of a screen share receives it separately, up to 5 Mbit/s each at 1080p.

1. **Two DNS names** pointing at the server's IP (A records), e.g. `chat.example.com` for the app and
   `livekit.example.com` for voice. Any DNS provider or free dynamic-DNS service will do.
2. **Firewall**: open TCP 80 and 443 (web and certificates), TCP 7881 and UDP 7882 (voice and video).
3. **On the server**, get this folder (e.g. `git clone`), then create `.env`. Without Node.js installed:
   ```sh
   cd voicechat
   docker run --rm -u "$(id -u):$(id -g)" -v "$PWD:/app" -w /app node:24-slim node scripts/init-env.mjs
   ```
4. **Edit `.env`**: set `APP_DOMAIN` and `LIVEKIT_DOMAIN` to your two names, `LIVEKIT_NODE_IP` to the
   server's public IP, and uncomment the `COMPOSE_FILE=` line.
5. **Start it**: `docker compose up -d --build`. `docker compose logs server` shows the admin link, now
   `https://chat.example.com/invite/…`. Caddy fetches the certificates in the first few seconds.

Invite friends exactly as [above](#invite-a-friend). To update later: `git pull`, then
`docker compose up -d --build`. In this mode the app is only reachable through HTTPS; port 8080 stays closed.

Limits to know about:

- Tested here on one machine with stand-in domain names and a locally trusted certificate (all four
  milestones pass that way), not yet on a real server with real DNS.
- Voice and video use UDP 7882, or TCP 7881 where UDP is blocked. A network that allows nothing but
  web traffic on port 443 (some workplaces and schools) cannot connect. That would need LiveKit's
  built-in TURN server on its own third domain, which is left out to keep the setup small.

## Development

```sh
npm install                 # once
node scripts/init-env.mjs   # once
npm run dev                 # LiveKit in Docker, server and web app with hot reload
```

Open <http://localhost:5173>. The admin link is printed in the `[server]` lines. Other commands:

| Command             | Does                                              |
| ------------------- | ------------------------------------------------- |
| `npm test`          | server tests (auth, invites, permissions, voice)  |
| `npm run typecheck` | TypeScript across all three packages              |
| `npm run format`    | Prettier                                          |
| `npm run build`     | production build of the web app and server bundle |

## Configuration

All settings are in `.env` (see `.env.example`, which documents each one). The only secrets are
`LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`; `init-env.mjs` generates them. Never commit `.env`.

| Setting              | Default                 | What it is                                              |
| -------------------- | ----------------------- | ------------------------------------------------------- |
| `APP_PORT`           | `8080`                  | Port the app is served on                               |
| `PUBLIC_URL`         | `http://localhost:8080` | Address people open; used in printed invite links       |
| `LIVEKIT_NODE_IP`    | `127.0.0.1`             | Address browsers send audio/video to (LAN or public IP) |
| `LIVEKIT_PUBLIC_URL` | derived                 | How browsers reach LiveKit (`wss://…` behind HTTPS)     |
| `TRUST_PROXY`        | `false`                 | `true` behind a reverse proxy that sets `X-Forwarded-*` |
| `APP_DOMAIN`         |                         | Hosting only: the app's domain name                     |
| `LIVEKIT_DOMAIN`     |                         | Hosting only: LiveKit's domain name                     |

## How it is built

```
voicechat/
├─ docker-compose.yml     LiveKit + app server; LiveKit's config is generated from .env
├─ Dockerfile             builds web app + server bundle into one small image
├─ scripts/               init-env.mjs (secrets), dev.mjs (hot-reload dev mode)
├─ shared/                types and zod schemas shared by server and web: API, WebSocket messages, voice
├─ server/src/
│  ├─ config.ts           reads .env; refuses to start with a missing or short secret
│  ├─ db/                 Kysely + SQLite: migrations and one module per table group
│  ├─ auth/               Argon2id password hashing, random tokens
│  ├─ access.ts           the one membership check every room action goes through
│  ├─ routes/             auth, admin, rooms (+ history), voice (token + LiveKit webhook)
│  ├─ realtime/           WebSocket hub (chat, presence) and voice presence
│  ├─ livekit/            token signing and the LiveKit server API
│  └─ cli.ts              create-invite
└─ web/src/
   ├─ platform/           browser vs. desktop differences (screen capture), see below
   ├─ api/, realtime/     REST client and WebSocket client
   ├─ voice/              LiveKit connection (controller.ts), data bus, local preferences
   ├─ stores/             rooms, chat, presence, voice presence (zustand)
   └─ features/, ui/      screens and components
```

**Data model** (SQLite, behind Kysely so a move to Postgres is a dialect change plus migrations):
`users` (kind `human` or `bot`, admin flag, password hash), `sessions` (token hash, sliding 30-day expiry),
`invites` (code hash, expiry, max uses, use count, revoked), `invite_rooms`, `rooms`, `room_members`,
`messages`. A room's voice channel is the LiveKit room `room-<id>`; each person is `user-<id>`.

**Security:**

- Passwords: Argon2id (19 MiB, 2 passes). Unknown usernames take as long as wrong passwords.
- Sessions: a random 256-bit token in an httpOnly, SameSite=Lax cookie (Secure over HTTPS); the database
  stores only its SHA-256. Logout ends the session and closes its WebSockets.
- Cross-site requests: state-changing requests and WebSocket connections must come from the app's own
  origin.
- Invites: 128-bit random codes, stored hashed, always expiring, single-use by default. Redeeming one is
  one conditional database update, so two people can't use the same code at the same moment.
- Rooms: one membership check (`server/src/access.ts`) guards reading history, posting, member lists,
  live messages and voice tokens. Non-members get the same "not found" as for a room that doesn't exist,
  admins included. Every WebSocket message re-checks the session and membership.
- Voice: only the server signs LiveKit tokens, after the membership check. A token is for one room, has
  a fixed identity, allows only the microphone, screen share and data, and expires after 5 minutes if
  unused. LiveKit's webhooks (signed with the API secret) let the server remove anyone in a call who
  isn't a member, and disconnect people when they are removed from a room.
- Rate limits on login, signup, invite checks and chat messages. Request bodies are size-capped.
- No dependency may run install scripts (`.npmrc`).

## Built for what comes next

**Bots (your Vision assistant).** A bot is a normal user with `kind = 'bot'`: it belongs to rooms, passes
the same membership check and gets its voice token from the same function. That token marks it as LiveKit's
_agent_ kind, so clients show a "bot" tag. To connect Vision later: give bots a way to authenticate (an API
key per bot, stored hashed, exchanged for a session). Then Vision calls
`POST /api/rooms/:id/voice/token` and joins with any LiveKit SDK (Python, Node, Rust…) to listen and
speak. Nothing else changes.

**Custom real-time data (your DAW).** `web/src/voice/dataBus.ts` gives any app in a call its own namespace
over LiveKit's data channels:

```ts
const bus = voice.dataBus('daw'); // null when not in voice
bus.onJson('transport', (state, from) => console.log(from.userId, state));
await bus.publishJson('transport', { playing: true, beat: 17 }); // reliable by default
await bus.publish('cursor', bytes, { reliable: false }); // fast, may drop
await bus.sendBytes('project', snapshot, { toUserIds: [2] }); // any size, chunked
bus.handle('ping', (payload, from) => 'pong'); // request/response
await bus.call(2, 'ping');
```

The voice token already grants data publishing. A future "data only" join (no microphone) is one more
grant shape in `livekit/tokens.ts`.

**Desktop app (Electron).** The web app has no browser-only code outside `web/src/platform/`.
The interface there (`types.ts`) describes what the desktop app will provide:
its own screen/window picker built from `desktopCapturer`, and the main process answering the
same `getDisplayMedia` call through `session.setDisplayMediaRequestHandler` (with `audio: 'loopback'`
for system audio on Windows; as of Electron 45 loopback capture is Windows-only). Remote control of
each other's PCs, with per-session consent, would use the data bus's request/response calls for the
consent step.

## Troubleshooting

- **Joined voice but can't hear anyone / "Lost the connection to voice."** LiveKit is telling browsers
  the wrong address. On one computer `LIVEKIT_NODE_IP=127.0.0.1` is right; across devices it must be
  the server's LAN or public IP, and UDP 7882 (or TCP 7881) must be open.
- **"Microphone access is blocked."** Click the icon left of the address bar and allow the microphone.
  On another device over plain `http://`, see step 5 of the two-device test.
- **"The browser paused audio."** Click the yellow button in the voice bar; browsers require a click
  before playing sound.
- **Port already in use.** Change `APP_PORT` in `.env`. LiveKit needs 7880, 7881 and 7882/udp.
- **Start over.** `docker compose down -v` deletes all data; the next start prints a new admin link.
