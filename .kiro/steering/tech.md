---
inclusion: always
---

# Tech rules

## Stack

- Plain HTML, CSS and JavaScript. No build step, no framework, no external assets or fonts.
- Classic `<script>` tags sharing one global namespace `window.AR` (ES modules break on `file://`).
- The game must run by opening `index.html` directly and from GitHub Pages.

## Files

| File | Owns |
| --- | --- |
| `js/sprites.js` | Palette-string pixel sprites, generated pumpkins (`AR.Sprites`) |
| `js/audio.js` | Web Audio synthesis and the sequencer (`AR.Music`) |
| `js/world.js` | Map data and pre-rendered static layers (`AR.World`) |
| `js/main.js` | State, input, lighting, characters, HUD, render pipeline |
| `js/i18n.js` | English / Japanese text (`AR.I18N.t(key)`), language detection |

## Text

- Every player-facing string goes through `js/i18n.js` (`T('key')` in JS, `data-i18n` in HTML).
  Add both English and Japanese for every new key. Never hard-code display text.
- Language: `?lang=en|ja`, then the saved choice, then the browser language. `?demo=1` is always
  English.

## Art and rendering (HD-2D)

- Pixel layers (floor, buildings, characters, emissive details) are drawn at low resolution and
  scaled up with nearest-neighbour. Never paste a finished picture as a background.
- Light, bloom, depth of field, haze, dust motes and bokeh are composed at display resolution.
- Darkness is a multiply-style overlay with light "holes"; floor reflections are masked by the
  wet-floor mask and the mirror world by the puddle mask.
- Heavy effects degrade automatically (`FX.level`): bloom first, then depth of field.

## Music

- 88 BPM, A minor, one sequencer clock (`AR.Music`) driven by `AudioContext.currentTime` with a
  `performance.now()` fallback so visuals keep the beat even without audio.
- Layers: 0 rain, 1 beat, 2 glass melody, 3 hum, 4 bass, 5 chorus, 6 water voice, 7 everyone sings.
- `requestLayer(i)` queues a part; it plays muffled until the next bar head, then opens.
- Every scheduled note also emits a visual event (`drain`) so characters and the HUD react in sync.
- Synthesize all sound; no samples, no copyrighted music.

## Testing hooks

- `index.html?start=1&lit=0,1,2&x=..&y=..&t=..` jumps to a state (skips the title).
- `&home=1` starts the town-wide homecoming, `&mirror=1&mx=..&my=..` enters the puddle world,
  `&p6=1` lights the sixth pumpkin.
- Runtime errors are written into `#errlog`, so a headless `--dump-dom` run can detect them.
- `index.html?demo=1` makes the game play itself (about 2.5 minutes, English captions, a closing
  "Built with Kiro" card) for recording the submission video. The script is `DEMO_SCRIPT` in
  `js/main.js`; keep it in sync when the map or story changes.
