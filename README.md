# Asteroids

A small asteroid shooter for macOS, written in [Blood](https://github.com/anomalyco/blood).

![The ship firing at drifting rocks while one explodes](docs/screenshot.png)

Turn, drift and shoot. Large rocks split into two medium ones, and medium rocks into two small ones. Clear them all and a bigger wave arrives. You have three lives.

## Controls

| Key | Action |
|---|---|
| ← → | Turn |
| ↑ | Thrust |
| Space | Fire (hold to keep firing) |
| P | Pause or resume |
| Enter | Start, resume or play again |
| M | Mute or unmute |
| Esc | Quit |

The game pauses by itself when you switch to another window.

## Scoring

| Rock | Points |
|---|---|
| Large | 20 |
| Medium | 50 |
| Small | 100 |

## Build and play

You need a Mac with Apple Silicon, macOS 15 or newer, Xcode Command Line Tools 16.3 or newer, and [Blood](https://github.com/anomalyco/blood#get-started). It was built with Blood 0.0.19. Blood is pre-alpha, so other versions may not work.

In the project folder, run:

```sh
blood build asteroids.main -o ./asteroids
./asteroids
```

To watch the game play itself, run `./asteroids --demo`.

## Code

| File | Contents |
|---|---|
| [`game.blood`](game.blood) | The rules: movement, collisions, scoring and waves |
| [`draw.blood`](draw.blood) | The drawing |
| [`sound.blood`](sound.blood) | The sound effects, all generated in code |
| [`sound.c`](sound.c) | A small mixer that plays them through macOS |
| [`main.blood`](main.blood) | The window, the game loop and the keys |
| [`docs/design.md`](docs/design.md) | The design note |

Speeds and the fire rate are at the top of `game.blood`. Run the tests with `blood test`.

## License

[MIT](LICENSE)
