# Notices

**Hugo Duprez.** `src/core/sim.js` and the effects that say so at the top of their file adapt Sprite Fusion's
open-source pixel art VFX (https://www.spritefusion.com/pixel-art-vfx), Copyright (c) 2026 Hugo Duprez, MIT License.

**Hollow Crown.** `src/core/act.js` adapts how Hollow Crown plays its skills (poses on 12 fps steps, hit-stops, the springy
straw target), from
https://github.com/rehan-remade/hollow-crown, Copyright (c) 2026 rehan-remade, MIT License.

**Patch Pixel.** The font in `gallery/fonts` is Patch's own and is not covered by this repository's MIT license. See
`gallery/fonts/NOTICE.md`.

**FarmDelve.** Copied from https://github.com/patch-gg/pixelfx at 5294518 (0.3.1). Only the files FarmDelve
uses are here. Changes are marked `FarmDelve` in the code: `core/index.js` and `core/fx.js` leave out the stock
character, `core/painter.js` and `core/fx.js` add a scale, `sword-slash` and `spin-slash` are redrawn to
match the tiles they hit, and `status/rage` leaves out the parts that redraw the character. `pickups/collect-burst` is copied as is (only its import paths changed), and `spawn/sprout-gather` and `status/fury-aura` are written for FarmDelve. Hollow Crown's `act.js` and the gallery's font, named above, are not copied.
