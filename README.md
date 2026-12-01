# Particle Router

A physics puzzle game for secondary school students. Place magnetic fields, charged plates, accelerator rings and other parts so that an electron, proton, neutron or beam of light reaches its goal. Every level is about one real idea, explained in simple words.

**Play it in your browser:** open the GitHub Pages site for this repository. Nothing to install.

## How to play

1. Pick a level on the home screen.
2. Read the short brief at the top left. The checklist under it shows what the level needs.
3. Click a part on the right, then click the board to place it. Drag it to move it, and use the handles to resize or rotate it. Click a placed part to change its settings.
4. Press **Run**. The level is won when every item in the checklist is ticked.

The **Sandbox** (below the levels) has every part, no goal and no time limit, for free experiments.

## What you learn

The 25 levels build up one idea at a time:

| Levels | Ideas |
|---|---|
| 1–5 | Magnetic fields turn charges; electrons turn the other way, and much more sharply; electric fields bend paths into curves |
| 6–8 | Accelerator rings: the cathode speeds up positive particles, the anode speeds up electrons |
| 9–12 | Neutrons ignore fields; a (made-up) converter changes particle type; a particle trapped in a field goes round in circles, with period T = 2πm / (qB) |
| 13–15 | Neutron decay: n → p + e; recombination in a solar cell |
| 16–17 | LEDs: glow colour comes from band gap + kinetic energy, λ = 1240 / E |
| 18–21 | The photoelectric effect: work function, threshold frequency and energy conservation |
| 22–24 | Quantum tunnelling through thin walls: lighter and faster particles leak further |
| 25 | Final test: a tiny "planet" orbit |

A guide to all the physics is at the bottom of the home screen.

## Run it on your own computer

Download the repository and double-click `index.html` (Chrome or Edge work best). Browsers don't let a page opened from your disk read other files by itself, so the first time it asks you to choose `levels.json` from the same folder. In Chrome and Edge the choice is remembered.

## Files

| Path | What it is |
|---|---|
| `index.html` | The game page |
| `js/engine.js` | Physics and drawing |
| `js/game.js` | Menus, controls and animations |
| `levels.json` | All 25 levels |
| `assets/` | Artwork (SVG) |

All levels live in `levels.json`; the game reads it when it starts, so a new `levels.json` changes the levels on the site. The level editor used to make them is kept separately and is not part of this repository.

## Notes on the physics

The game uses simplified, deterministic physics so that every puzzle has a clear answer. Real particle paths are messier, and the converter is a deliberate fiction (in nature particles change only through decays). Energies use 1 eV units and λ (nm) = 1240 / E (eV), as in school physics.
