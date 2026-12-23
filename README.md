<img src="docs/icon.png" width="96" alt="">

# Asteroids

A small asteroid shooter for macOS, written in [Blood](https://github.com/anomalyco/blood).

![The ship dodging a saucer and its shots, with a ×3 combo running](docs/screenshot.png)

Turn, drift and shoot. Large rocks split into two medium ones, and medium rocks into two small ones. Clear them all and a bigger, faster wave arrives. Saucers cross the screen and shoot back. You have three lives, and every 5,000 points earns another.

## Download

**[Download Asteroids for Mac](https://github.com/karthikeyan-amk/asteroids/releases/latest)**. You need a Mac with Apple Silicon (M1 or newer) and macOS 15 or newer.

1. Download the zip file and double-click it to unzip it.
2. Move **Asteroids** to your Applications folder and open it.
3. The first time, macOS says it can't check the app, because it isn't signed by a registered Apple developer. Click **Done**, open **System Settings → Privacy & Security**, scroll down and click **Open Anyway**.

You only need step 3 once. If you'd rather not, you can [build it yourself](#build-it-yourself).

## Controls

| Key | Action |
|---|---|
| ← → or A D | Turn |
| ↑ or W | Thrust |
| Space | Fire, when shooting is set to **SPACE** (hold to keep firing) |
| ↓ or S | Hyperspace: jump to a clear spot (recharges in 5 seconds) |
| P | Pause or resume |
| Enter | Start, resume or play again |
| M | Mute or unmute |
| Esc | Quit |

The ship shoots by itself. To shoot with Space instead, click **SPACE** under Options on the title, pause or game-over screen. You can turn the sound off there too. The game remembers both choices.

The game pauses by itself when you switch to another window.

## Scoring

| Target | Points |
|---|---|
| Large | 20 |
| Medium | 50 |
| Small | 100 |
| Saucer | 200 |
| Hunter saucer (small, aims at you, from 8,000 points) | 1,000 |

Hits less than two seconds apart build a combo. Every four hits raise the multiplier, up to ×5. Your best score is saved on your Mac.

## Power-ups

Saucers always drop one, and rocks sometimes do.

| Ring | Effect |
|---|---|
| Teal, with a small circle | Shield: takes one hit for you |
| Yellow, with three rays | Triple shot for 9 seconds |
| Orange, with two arrows | Rapid fire for 9 seconds |
| White, with a star | Nova: breaks everything near you |

## Build it yourself

You need a Mac with Apple Silicon, macOS 15 or newer, Xcode Command Line Tools 16.3 or newer, and [Blood](https://github.com/anomalyco/blood#get-started). It was built with Blood 0.0.19. Blood is pre-alpha, so other versions may not work.

In the project folder, run:

```sh
blood build asteroids.main -o ./asteroids
./asteroids
```

To watch the game play itself, run `./asteroids --demo`. To make the app and its zip file, run `tools/package.sh 1.0.6`.

## Code

| File | Contents |
|---|---|
| [`src/game.blood`](src/game.blood) | The rules: movement, collisions, scoring and waves |
| [`src/draw.blood`](src/draw.blood) | The drawing |
| [`src/menu.blood`](src/menu.blood) | The title, pause and game-over screens |
| [`src/sound.blood`](src/sound.blood) | The sound effects, all generated in code |
| [`src/sound.c`](src/sound.c) | A small mixer that plays them through macOS |
| [`src/save.blood`](src/save.blood) | The saved best score and options |
| [`src/main.blood`](src/main.blood) | The window, the game loop and the keys |
| [`docs/design.md`](docs/design.md) | The design note |

Speeds and the fire rate are at the top of `src/game.blood`. Run the tests with `blood test`.

## License

[MIT](LICENSE)
