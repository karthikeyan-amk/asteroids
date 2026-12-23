# Asteroids: design and build plan

**Goal:** a small native Mac asteroid shooter in Blood, made for fun and to try the language.

## Rules
- Left/Right turn, Up thrusts, Space fires, P pauses, Enter starts or restarts, Esc quits.
- The ship drifts. Everything wraps round the window edges.
- Large rocks split into two medium, medium into two small. Scores: 20, 50, 100.
- Three lives. After a crash the ship returns in the centre with 2.5 s of protection.
- Wave n starts with 3 + n rocks, at most 10. Rocks never appear on top of the ship.
- Look: glowing outlines on near-black, engine flame, particles, screen shake, twinkling stars.
- Not in this version: sound, saved high scores, enemy ships.

## Approaches
- **Native `ui` window (chosen):** smooth vector drawing, and it reports key releases.
- Terminal: blocky. Browser: needs extra WebAssembly setup.

## Parts
- `game.blood`: all rules. No window, clock or drawing, so tests can run it.
- `draw.blood`: turns a `Game` into canvases and text. One canvas holds 256 strokes, so rocks
  are drawn 8 to a canvas and particles are capped.
- `main.blood`: the window, the loop and the keys.
- `game_tests.blood`, `main_tests.blood`: tests for the rules, and for keys going through the UI.

`./asteroids --demo` plays by itself. `--bench` does so for 10 seconds and prints frame timing.

The simulation runs in fixed 1/120 s steps fed by real elapsed time, so speed does not depend on
the display's refresh rate.

## Easy to get wrong (each has a test)
1. A quick tap of Space between two frames must still fire.
2. A long stall (sleep, window drag) must not make the game jump ahead.
3. Losing window focus must release held keys and pause.
4. One bullet must destroy only one rock.
5. Shrinking the window must not strand objects outside it.
