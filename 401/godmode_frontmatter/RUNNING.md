# Running Shard Runner (MVP)

This is a single-page vanilla HTML/CSS/JS canvas game.

## Option A: Open the file directly
1. Open `index.html` in a modern browser (Chrome, Firefox, Safari).
2. Press `Enter` to start.

If keyboard input does not work as expected (rare), use Option B.

## Option B: Serve locally (recommended)
From the repo root:

```sh
python3 -m http.server 8000
```

Then open:
- `http://localhost:8000/`

Stop the server with `Ctrl+C`.

## Controls
- Move: `WASD` or arrow keys
- Pause/unpause: `Space`
- Start/restart: `Enter`

## Expected MVP Behavior (per spec)
- Timer starts at 60s and counts down.
- You win by collecting **25 shards** before time runs out.
- You lose if time reaches 0 (and you have <25 shards) or you lose all **3 hearts**.
- The game targets **3 shards** present. When you collect one, a replacement spawns after ~0.25s (so it can briefly drop to 2), and spawns at least 80px from you.
- Hazards:
  - Drifters: start with 2, +1 at 20s, +1 at 40s (max 4)
  - Dashers: start with 1, +1 at 30s (max 2), dash roughly every 2.5s for ~0.35s
