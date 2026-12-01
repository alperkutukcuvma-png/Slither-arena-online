# Slither Arena Online

Public room, up to 20 concurrent real browser players, no bots.
- Real-time WebSocket server (Node.js)
- Optional room-wide immortality toggle (press M)
- Respawn restores the player's previous length
- Wide camera zoom (mouse wheel), minimap, leaderboard
- Move with mouse; boost with click or Space

## Run locally
1. Install Node.js 18+
2. In this folder run: `npm install`
3. Run: `npm start`
4. Open `http://localhost:3000` in multiple browser windows.

## Publish online
Deploy this folder to a Node.js hosting service that supports persistent WebSocket connections.
Set the start command to `npm start`; expose the assigned PORT.
The public URL can then be shared with friends.

Note: this is an original prototype, not a modification of slither.com. Room is public; anyone with the URL can join until 20 concurrent players. The M key toggles room-wide immortality for everyone, so it is a casual-play setting, not competitive anti-cheat.
