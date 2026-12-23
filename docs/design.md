# Asteroids: design and build plan

**Goal:** a small native Mac asteroid shooter in Blood, made for fun and to try the language.

## Rules
- Left/Right or A/D turn, Up or W thrusts, Down or S jumps through hyperspace, the ship fires by itself or with Space (buttons on the title, pause and game-over screens choose, and the choice is saved), P pauses, M mutes, Enter starts or restarts, Esc quits.
- The ship drifts. Everything wraps round the window edges.
- Large rocks split into two medium, medium into two small. Scores: 20, 50, 100.
- Three lives. After a crash the ship returns in the centre with 3 s of protection. A hit needs the ship to be inside the rock's drawn outline, and holds the picture for 0.16 s so the player sees it.
- Wave n starts with 2 + n rocks, at most 10. Rocks never appear on top of the ship.
- Look: glowing outlines on near-black, engine flame, particles, screen shake, twinkling stars.
- Sound: shots are silent, because they never stop. Breaking rocks, crashes, the engine, and short tunes for a new wave, a new ship and game over.
- Saucers arrive every 22 s and shoot at random. From 8,000 points they are small and aim.
- Power-ups: a one-hit shield, triple shot, rapid fire and a nova blast. A crash loses them all.
- Combo: every four hits less than 2 s apart raise the multiplier, up to 5.
- An extra ship every 5,000 points, at most five. Rocks speed up by 5% a wave.

## Approaches
- **Native `ui` window (chosen):** smooth vector drawing, and it reports key releases.
- Terminal: blocky. Browser: needs extra WebAssembly setup.

## Parts
- `src/game.blood`: all rules. No window, clock or drawing, so tests can run it.
- `src/draw.blood`: turns a `Game` into canvases and text. One canvas holds 256 strokes, so rocks
  are drawn 8 to a canvas and particles are capped.
- `src/sound.blood`: makes every effect in code. The game only announces events (`Cue`), so its rules stay testable.
- `src/sound.c`: Blood has no audio output, so this mixes and plays the effects through macOS. It takes no locks.
- `src/save.blood`: the best score and the shooting and sound options, in `~/Library/Application Support/Asteroids/`. Self-play never saves.
- `tools/`: draws the icon, and builds the app and its zip.
- `src/main.blood`: the window, the loop and the keys.
- `tests/`: tests for the rules, keys and sound.

`./asteroids --demo` plays by itself. `--bench` does so for 10 seconds and prints frame timing.

The simulation runs in fixed 1/120 s steps fed by real elapsed time, so speed does not depend on
the display's refresh rate.

## Easy to get wrong (each has a test)
1. A quick tap of Space between two frames must still fire.
2. A long stall (sleep, window drag) must not make the game jump ahead.
3. Losing window focus must release held keys and pause.
4. One bullet must destroy only one rock.
5. Shrinking the window must not strand objects outside it.
