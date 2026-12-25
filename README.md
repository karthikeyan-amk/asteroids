# Asteroids: Star to Star

A 3D space game for the browser. Fly from star to star, break asteroids for the fuel inside them, and see how far you get. The map never ends.

[![Flying from the cockpit and from behind the ship, breaking asteroids on the way to a star](docs/gameplay.gif)](https://karthikeyan-amk.github.io/asteroids/)

**[Play it in your browser](https://karthikeyan-amk.github.io/asteroids/)** or [watch the gameplay video](https://karthikeyan-amk.github.io/asteroids/gameplay.mp4) (29 seconds, with sound).

## Play

[Open the game](https://karthikeyan-amk.github.io/asteroids/). There is nothing to install, and your progress is kept in your browser.

To run it on your own computer, you need [Node.js](https://nodejs.org) 22.12 or newer. In the project folder, run:

```sh
npm install
npm run dev
```

Then open the address it prints. To watch the game play itself, add `?demo` to the address.

## How it works

Choose one of the two or three stars you can reach, and fly there. When you arrive, that star becomes your home and your progress is saved. If you don't make it, your escape pod takes you back to the star you left. You never go back to the beginning.

- **Fuel:** a full tank lasts about half a trip. Broken rocks can leave green crystals. Fly through them to refuel.
- **Hull:** three hits and the ship is lost.
- **Iron rocks:** the dark, shiny ones can't be broken. Dodge them.
- **Storms:** two come on every trip.
- **Saucers:** they shoot back, from the second star on.

Large rocks take three hits and split into two medium ones. Medium rocks take two hits and split into two small ones. Hits close together build a combo, up to ×5.

![The view from the cockpit: a star behind a cluster of asteroids, holograms of the ship and the star, and a dashboard with a radar](docs/cockpit.jpg)

## Controls

| Key | Action |
|---|---|
| Mouse, arrow keys or WASD | Steer |
| Mouse button or Space | Shoot at what you point at (hold to keep firing) |
| V | Change the view: cockpit, from behind, or riding close |
| P or Esc | Pause |
| M | All sound on or off (music has its own switch in the menu) |

In the cockpit and riding views, the ship flies towards the pointer for as long as it is away from the middle of the screen. You can turn on automatic shooting in the menu. If your computer gets warm, set Graphics to Battery saver there too. The game pauses by itself when you switch to another window.

![Riding close behind the ship's canopy, with asteroids in front of an orange star](docs/riding.jpg)

### On a phone or tablet

Drag a finger anywhere to steer and shoot, and lift it to steady the ship. Buttons at the bottom pause and change the view.

You can also steer by tilting: set Steering to Tilt in the menu, and hold a finger down to shoot. Hold the phone any way you like. The game learns it in the first two seconds of a flight. An iPhone asks for permission first.

![Three phone screens: the start screen, choosing the next star, and flying from the cockpit](docs/phone.jpg)

## Power-ups

Rocks sometimes drop one, and saucers always do.

| Ring | Effect |
|---|---|
| Teal, with a small circle | Shield: takes one hit for you |
| Yellow, with three rays | Triple shot for 9 seconds |
| Orange, with two arrows | Rapid fire for 9 seconds |
| White, with a star | Nova: breaks everything near you |

## Models

The ship, cockpit, rocks and other objects are made in [Blender](https://www.blender.org). You only need Blender to change them.

- **The ship** is `models/ship_finished.blend`. Edit and save it, then run `npm run ship` to put it in the game.
- **Everything else** is built by `models/make_models.py`. Run `npm run models` after changing it.

Both commands expect Blender in the Applications folder of a Mac.

## Statistics

The published game counts visits with Cloudflare Web Analytics, which uses no cookies. If a player allows it, Google Analytics also counts flights, stars reached, ships lost and changed settings. The player can turn that on or off at any time with Statistics in the menu. Neither runs with `npm run dev`.

## Code

| Folder | Contents |
|---|---|
| [`src/game`](src/game) | The rules: flight, map, steering and progress. No graphics |
| [`src/view`](src/view) | The 3D drawing, with [Three.js](https://threejs.org) |
| [`src/ui`](src/ui) | The menus and the flight display |
| [`tests/web`](tests/web) | Tests for the rules |
| [`docs/superpowers/specs`](docs/superpowers/specs) | The design note |

Run the tests with `npm test`. Make a version to put online with `npm run build`, which writes to `dist`. Every push to `main` is [tested](.github/workflows/test.yml).

To put a new version online, commit your changes, then run:

```sh
npm version 2.1.0
git push --follow-tags
```

The first command sets the version, and makes a commit named "Asteroids 2.1.0" and the tag `v2.1.0`. Then [draft a release](https://github.com/karthikeyan-amk/asteroids/releases/new) on GitHub, choose that tag, write what's new and publish it. GitHub Actions then [puts it online](.github/workflows/publish.yml), and the deployment carries the version's name.

## The first version

The first Asteroids was a 2D game for Mac. You can still [download it](https://github.com/karthikeyan-amk/asteroids/releases/tag/v1.0.6), and its code is under the `v1.0.6` tag.

## License

[MIT](LICENSE)
