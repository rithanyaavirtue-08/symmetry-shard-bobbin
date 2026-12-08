# Symmetry-Shard Bobbin

A 2D HTML5 Canvas physics puzzle game set in a stained-glass cathedral workshop above surging ocean tides.

## Core Gameplay
- Steer mechanical bobbin nodes (`1`, `2`, `3`) connected by elastic tension threads.
- Reel shards across the rose window (`Space`), adjust orientation (`←` / `→` or `Q` / `E`), and lock symmetrical pairs (`Enter`).
- Adapt to reversing **Ebb** and **Flood** tide currents while conserving limited spool thread across **10 progressive levels**.

## Controls
- **Mouse Click / Drag**: Select a shard or bobbin and tug within thread tension
- **WASD / ↑ ↓**: Move active bobbin or selected shard
- **← / → (or Q / E)**: Rotate selected shard
- **1 / 2 / 3**: Select bobbin node
- **Space**: Activate bobbin reel pull
- **Enter**: Confirm & lock shard alignment
- **P / R**: Pause / Restart level

## Running Locally
Serve the repository folder over HTTP and open `index.html`:

```bash
python -m http.server 8766 --bind 127.0.0.1
```

Then visit `http://127.0.0.1:8766/`.
