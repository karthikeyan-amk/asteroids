# Star to star: 3D Asteroids design

Status: built.

## Intent
Turn Asteroids from an endless flat arena into a 3D journey with somewhere to go. The player flies
from star to star, shooting through asteroids on the way. The number of stars is endless; each
flight is not.

## What the player asked for
- 3D, flying in one direction towards a visible target star.
- Stages with an end, on a map with endless stars.
- Asteroids on the way, which are shot and damaged.
- Reaching the star completes the stage.
- Failing returns the player to the star they left. Progress is never reset to the first stage.
- Every object properly designed.
- Three.js instead of Blood.
- Blender for the objects, partly to learn it.

## Approaches
- **Three.js (picked by the player):** real lighting, depth and models; runs in a browser. The game code is rewritten.
- Blood canvas: keeps the sounds, menus and saving, but has no camera, lights or models.

## The loop
1. **Map.** The current star is lit, with 2 or 3 reachable stars ahead. Choose one and launch.
2. **Flight.** The ship always moves forward. The player steers up, down, left and right within a
   corridor. The target star starts as a point and grows. A bar shows the distance left.
3. **Arrival.** Rocks stop appearing, the star fills the view, and the score is shown. The star
   becomes home and progress is saved. Back to the map.
4. **Failure.** The ship breaks up, an escape pod ejects and flies back to the star the player left.
   They can retry the same trip or pick another star.

## Rules (builder's calls, easy to change)
- The hull takes 3 hits. It is repaired at every star. There are no lives.
- Flight 1 lasts about 60 seconds. Each later one is 5 seconds longer, up to 150.
- Rocks become more frequent and faster with each star reached, up to a cap.
- The choices on the map differ: a calm route, or a dense one worth more points.
- Large rocks take 3 hits, medium 2, small 1. Damage shows as glowing cracks. Large rocks split into
  medium, and medium into small.
- Saucers appear from the second star on.
- Doing nothing must never win. A full tank lasts about half a trip. Broken rocks leave green fuel crystals,
  which drift away from the ship's path, so the player has to shoot and steer. An empty tank ends the flight.
- Some rocks are iron: shots bounce off, so they have to be dodged. Two asteroid storms come on every trip.
- Shield, triple shot, rapid fire and nova carry over from the current game. So do combos.
- Points from a failed flight are lost. Points from a completed one are kept.
- The map comes from a saved seed, so it is endless but the same each time the game is opened.
- "New journey" on the menu starts again, after asking for confirmation.

## Opening screen
The name fills the window inside the 3D scene, and its O is the player's home star. Its colour lights
the letters and colours the main button, so the screen changes along the journey. The ship waits in
front. Starting sends it into the star, whose light clears to show the map; a click or a key skips
this, and it is left out when the system asks for less motion. The full list of keys is on the pause screen.

## Between flights
These screens share the opening's look: a name in huge letters, a real star, and the ship in front.
- **Choosing a star:** the ship waits in front of the two or three stars it can reach, with more beyond them.
  The chosen star swells, its name fills the sky, and the ship turns to it. A click chooses a star, and a
  second click on it flies there. The list, the arrow keys and Enter do the same.
- **Arriving:** the star's name rises behind it like a sunrise, and the ship flies in. Shows the points and the stars reached.
- **Coming home:** the same view of the star that was left, dimmer, with the escape pod. Shows how far the ship got, and one tip.
- **Pause:** the flight stays in sight behind the options and the keys.

## Views
`V`, or the View option, goes round three views, and so does the button at the bottom right. The choice is remembered, and the cockpit is the first.
- **Cockpit:** from the pilot's seat. The dashboard shows fuel, hull, a radar of what is ahead, and the time left.
  Glass above it names the target. Overhead are the guns and shield, and two holograms show the ship and the star ahead.
- **Riding close:** just behind the canopy, on the ship's back.
- **From behind:** the wide view.

In the first two the ship flies towards the pointer for as long as it is off centre. In the last it goes
to the pointer. After a crash the view always goes outside, to show the escape pod.

Every flight opens with a wide view of the ship, then the camera glides to the player's view. On arrival it
glides out again. With less motion asked for, it cuts instead.

## Aiming
Shots go where the pointer is. The rules get the line from the camera through the pointer, find the nearest
thing under it, and lead the shot so that it meets a moving target. A target just beside the line is hit too,
except iron. With the keys, the line runs straight ahead of the ship. The crosshair closes on a target and
turns red and dashed on iron.

## Graphics
| Setting | Pixels for each of the window's | Most frames a second | Glow and shadows |
|---|---|---|---|
| Battery saver | 1 | 30 | No |
| Balanced (the default) | 1.5 | 60 | Yes |
| Best | 2 | No limit | Yes |

A paused game draws 10 frames a second.

## Controls
Mouse, arrow keys or WASD steer. Hold the mouse button or Space to shoot, or choose automatic shooting in the options. P pauses,
M mutes. Losing window focus pauses. 

By touch, the crosshair moves as the finger does, from wherever it was, so the finger never covers it. The guns fire while the
finger is down. Lifting it lets the crosshair glide back to the middle on board, which holds the ship still. A second finger can press buttons.

Steering by tilt is a choice in the menu. However the player holds the phone is straight ahead: it is
learned in the first two seconds, and a new way of holding it is learned over a few more. If the
phone never tells how it is held, or the player says no, dragging still works.

## Phones and tablets
The 3D picture is fitted into the free space between the words, so they never cross. On a phone the pilot leans in: the window
fills the screen, the cut-off instruments go dark, and the flight display names the hull, the fuel and the way instead.

Settings keep room for their longest value, so changing one moves nothing. If a phone's font is too wide for them, they shrink.

## Statistics
Only the published game counts anything. Cloudflare counts visits without cookies. Google Analytics counts flights, stars reached,
ships lost and changed settings, and loads only after the player allows it. The game asks once. After that it is a choice in the menu.

## Objects
Solid objects are modelled in Blender and exported as `.glb` files, which Three.js loads. Things made
of light or motion stay in code, because the game has to animate them.

| Made in Blender | Made in code |
|---|---|
| Ship, asteroids, escape pod, saucer, power-up rings | Star surfaces and glow, flames, cracks, explosions, nebula, dust, map routes |

The ship lives in `models/ship_finished.blend`: edit and save it in Blender, then `npm run ship` puts it
in the game. Claude makes the other models with Blender Python scripts, which the player can open,
inspect and change.

Model rules, so any export drops straight in:
- The nose points along Blender's +Y, up is +Z, and the origin is at the centre.
- The ship is about 2 units long. Scale is applied before export.
- Budget: ship under 5,000 triangles, each asteroid under 1,000.
- Materials use Principled BSDF only, because other shader nodes do not export.
- Empties named `engine_left`, `engine_right` and `gun` mark where flames and shots start.

- **Ship:** faceted body, swept wings, glass cockpit, two engines with flames; banks as it turns.
- **Asteroids:** irregular solid rock with craters, several shapes and colours, tumbling.
- **Stars:** glowing, moving surface with a corona; colour and size vary by star.
- **Escape pod:** small capsule with a window, fins and one thruster.
- **Saucer:** metal disc with a glass dome and running lights.
- **Power-ups:** floating rings, using the current colours and marks.
- **Space:** layered star field, faint nebula, and dust streaks that show speed.
- **Map:** the same stars in 3D, joined by glowing routes, with visited ones marked.

## Structure
TypeScript, Three.js and Vite. Rules never import Three.js, so tests can run them without a screen.
- `src/game/`: flight rules, map generation, difficulty and scoring
- `src/view/`: scene, objects, effects and camera
- `src/ui/`: menu, on-screen display and results
- `src/sound.ts`: effects and music generated in code with Web Audio. The colour of the star sets the key, the music gains
  parts as the star comes near and in storms, and broken rocks climb a scale with the combo. Shots are silent
- `models/`: the Blender files and the scripts that make them
- `public/models/`: the exported `.glb` files
- `src/save.ts`: progress and options in browser storage
- `tests/`: rules, map and saving

## Must hold (each has a test, except frame rate)
- Every flight ends in arrival or failure.
- Failure never changes the current star, the stars reached or the saved score.
- Closing the game mid-flight reopens it at the star the player left.
- The same seed gives the same map. Every star has a way forward.
- Fast shots do not pass through rocks.
- Missing or damaged saved data starts a new journey instead of crashing.
- Long stalls do not make the game jump ahead.
- Aim for 60 frames a second on an Apple Silicon Mac.

## The Blood version
Its source, tests and packaging have been removed from the project. They remain in git history under the
`v1.0.6` tag, and existing downloads are not touched.
The old best score is not carried over, because the scoring is different.

## Not in this version
Permanent ship upgrades, multiplayer, online scores, touch controls, a Mac app, and publishing online.
