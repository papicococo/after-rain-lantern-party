# AFTER RAIN: Lantern Party

A short, chill-but-eerie Halloween browser game built with [Kiro](https://kiro.dev/) for Kiroween 2026
(category: Costume Contest).

Walk a rain-soaked back alley at night and light five jack-o'-lanterns. Each light reveals the
residents who were hiding in the dark and adds one new part to the same song: skeletons stomp the
beat, a witch clinks glasses for the melody, ghosts hum, a pumpkin-head band adds bass. The fifth
light opens the hidden party in the plaza, the song hits its chorus, every window in town fills
with dancers and the whole street sings.

Look closely at the puddles. Someone is standing in them who is not standing in the street.

**Play:** https://papicococo.github.io/after-rain-lantern-party/

## Controls

| | PC | Phone |
| --- | --- | --- |
| Walk | Arrow keys / WASD | Tap or drag where you want to go |
| Light / dance / look into a puddle | Space / Enter | Tap the pumpkin, or the round button |
| Sound (loud / quiet / off) | M | Top-right button |

On iPhone, turn off silent mode to hear the music.

## Run locally

No build step and no dependencies. Open `index.html` in Chrome, Edge, Firefox or Safari.

## How it works

- **Everything is generated in code.** No image, sound or font files: pixel sprites are palette
  strings, buildings and cobblestones are drawn procedurally, and all music is synthesized with
  the Web Audio API.
- **One song that never restarts.** A sequencer runs from the first frame. A newly lit part
  plays muffled "behind the wall" until the next bar head, then opens up. Walking near the next
  pumpkin lets you faintly hear the part you are about to add.
- **HD-2D look.** Crisp low-resolution pixel layers are scaled up with nearest-neighbour, then
  lighting, bloom, tilt-shift depth of field, light shafts, dust motes and bokeh are composed at
  display resolution.
- **A mirror world in the puddles.** Buildings and characters are reflected upside down in each
  puddle and ripple with the bass and kick drum.
- **Works with sound off.** Captions, a part indicator, music notes and character poses show
  every change.

## Project layout

```
index.html, style.css
js/sprites.js   pixel sprites and pumpkins
js/audio.js     synthesizer and sequencer
js/world.js     map data and static layers
js/main.js      game state, input, lighting, rendering, HUD
.kiro/steering  product and tech rules used to steer Kiro
```

## License

MIT. See [LICENSE](LICENSE).
