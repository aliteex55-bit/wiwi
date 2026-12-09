# Voicechat

A private voice, chat and screen-share app for a small group of friends.

Work in progress. Done: (a) accounts and invites, (b) rooms and text chat, (c) voice.

## Run it

Needs Docker (Docker Desktop on Windows/macOS) and Node.js 22 or newer.

```sh
node scripts/init-env.mjs     # once: creates .env with random secrets
docker compose up --build     # then open the admin link it prints
```
