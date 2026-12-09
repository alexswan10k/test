# Super Mario World — SNES-style platformer

A fan-made, single-level platformer that runs in the browser with no build step and no
dependencies. Open `index.html` and play.

Everything is drawn at 400×240 with a 5×7 pixel font and upscaled with nearest-neighbour
scaling. There are no image, font or audio files: the tiles, characters, background props
and the chiptune soundtrack are all generated at runtime.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Move | `←` `→` / `A` `D` | D-pad / left stick |
| Jump | `Z` / `Space` / `K` | A |
| Run (hold) | `X` / `J` / `Shift` | X / Y |
| Spin jump | `C` / `L` (also jumps on its own) | B |
| Pause | `Enter` / `P` / `Esc` | Start / Select |
| Mute | `M` | — |
| Restart | `R` | — |

Jump height is variable: tap for a short hop, hold for a full jump. Spin jumps break
blocks below you and bounce off enemies without hurting them.

## What's in the slice

- **Physics** — acceleration and skidding, run speed, variable-height jumps, coyote time,
  jump buffering, spin jumps, fixed 60 Hz timestep with render interpolation-free stepping.
- **Enemies** — Goombas (stomp to squash), Koopa Troopas (stomp into a shell, kick it, the
  shell knocks out other enemies and wakes up after a while) and Piranha Plants that hide
  when you stand next to their pipe.
- **Blocks** — `?` blocks (coins or a mushroom), breakable bricks, a hidden 1-up block, and
  bump animations.
- **Power-ups** — mushrooms make Mario big; taking a hit shrinks him, and the next hit
  costs a life.
- **Level** — one long course (about 240 tiles) with pits, pipes, staircases, floating
  platforms, a coin trail and a flagpole + castle finish with a time-bonus tally.
- **Meta** — lives, score, coins, best score in `localStorage`, pause, mute, game over and
  restart, title screen.
- **Audio** — WebAudio sound effects and a looping chiptune track, unlocked on first input.

## Running

```
open index.html
```

Works straight from the filesystem (`file://`) — no server, no bundler, no ES modules.
A local server also works if you prefer one.

## Development

`tools/smoke.mjs` is a dev-only headless-Chrome harness used while building the game. It
loads the page over CDP, steps the simulation deterministically and writes screenshots:

```
python3 -m http.server 8123
node tools/smoke.mjs http://localhost:8123/index.html /tmp/mario
```

It needs Chrome installed at the default macOS path and Node 18+ (for `fetch` and
`WebSocket`). It is not part of the game runtime.

## Fan project

This is an unofficial fan project made for learning and portfolio purposes. It is not
affiliated with, endorsed by or sponsored by Nintendo. All pixel art, level layout, music
and code here are original and were generated procedurally for this prototype; no assets
from any Mario game are included.
