# Slither Arena Online V4
- Public room, maximum 20 real browser players, no bots
- Administrator-only room-wide immortality (ADMIN_KEY environment variable)
- Same-length respawn
- Eight selectable snake skins
- Smooth client-side interpolation between authoritative server snapshots
- Lethal world boundaries (unless room immortality is enabled)
- Self and other-player collision checks
- Node.js + Express + WebSocket

## Render settings
Build: `npm install`
Start: `npm start`
Environment variable: `ADMIN_KEY` (keep secret)
