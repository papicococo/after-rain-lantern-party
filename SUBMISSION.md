# Kiroween 2026 submission draft

Fill in the `<...>` parts, then paste each section into the Devpost form.
Everything below describes what was actually done. Edit it if your own steps differ.

---

## Project name

AFTER RAIN: Lantern Party

## Category

Costume Contest

## Tagline (one line)

Light five jack-o'-lanterns in a rain-soaked alley and build one song, and one party, yourself.

## Links

- Play: https://papicococo.github.io/after-rain-lantern-party/
- Code: https://github.com/papicococo/after-rain-lantern-party
- Video: https://youtu.be/V0ilWuADCjQ

---

## Inspiration

Halloween at night, right after the rain. The cobblestones are still wet and every light
doubles in the puddles. We wanted the feeling of walking into a street that seems empty and
slowly realising the whole neighbourhood was there all along, waiting for someone to light the
first lantern.

## What it does

You walk a short back alley and a small plaza, seen from above like a diorama. Five pumpkins wait
in the dark. Before you light one you can only see your own feet, the next pumpkin's faint glow
and pairs of eyes. When you light it:

1. **Eaves**: skeletons appear and dance; their stomping starts the beat.
2. **Shop window**: a witch clinks glasses: the melody.
3. **Alley bench**: ghosts share candy and hum.
4. **Stair landing**: a pumpkin-head band adds the bass.
5. **Plaza**: string lights come on one by one, the song hits its chorus, every window in town
   lights up with dancing silhouettes, hidden townsfolk step out of their doors and sing, and
   everyone dances on the same beat. The black cat keeps sleeping.

It is all one song that never restarts. The picture reacts the instant you light a pumpkin. The
new part plays muffled "behind the wall" until the next bar head, then opens up, and the
residents jump in on that beat. Walk close to the next pumpkin and you can already faintly hear
the part you are about to add.

**The puddles.** Every puddle is a mirror: buildings, lights and characters are reflected upside
down and ripple with the kick drum and the bass. One small figure in a raincoat stands only in the
reflections, never in the street. It follows each new light. After the party it beckons from the
puddle in front of the one alley that stays dark all game. Look in, and the world flips: inside
the water that alley is lit with blue candles, rain falls upward, and a sixth pale pumpkin adds
a music-box "water voice" that turns the song's final chords from minor to major. Back outside,
the alley is still dark, but its puddle keeps reflecting the blue light.

After the finale you can dance with everyone: press on the beat and the lights and residents
answer.

Sound off? Captions, a part indicator, notes and poses show every change. It runs on PC
(arrows/WASD + Space) and phones (tap to walk, tap to light).

## How we built it

- **Plain HTML, CSS and JavaScript.** There is no build step, no framework and no asset files.
- **Pixel art from code.** Characters are palette-string sprites. Buildings, cobblestones,
  puddles and pumpkins are drawn procedurally into separate layers: floor, buildings, lights and
  characters are never one pasted picture.
- **HD-2D rendering.** Pixel layers are rendered at low resolution and scaled up with
  nearest-neighbour. Lighting (a darkness overlay with light holes), wet-floor reflections, the
  puddle mirror world, bloom, tilt-shift depth of field, light shafts, dust motes and bokeh are
  composed at display resolution. Heavy effects drop automatically when frames run slow.
- **All music is synthesized with Web Audio:** kick, bone clacks, glass bells, "oo" humming,
  plucked bass, chimes, accordion, an "ah" choir and a music box. A look-ahead sequencer
  schedules every note and emits a matching visual event, so dancing, ripples and the part
  indicator stay on the beat even with the volume off.

## How we used Kiro

<!-- Describe this honestly. The text below is a draft of what happened in this project. -->

- **Kiro IDE agent, from one prompt to a finished game.** The first request was a single
  detailed brief in Japanese: the story beats, the "sound joins on the next bar head" rule,
  accessibility with sound off, PC and phone controls, and the one alley that must stay dark.
  Kiro planned the architecture (sprites / audio / world / main), wrote every file and then
  iterated with us, feature by feature: HD-2D post-processing, the sneak-preview audio, the
  camera sweep, the puddle mirror world, the secret ending and the town-wide homecoming.
- **Kiro verified its own work in a real browser.** With no Node.js on the machine, Kiro wrote a
  PowerShell helper that runs headless Chrome. It captures a screenshot of any game state through
  URL test hooks (`?start=1&lit=0,1,2&x=..`) and dumps the DOM to read an on-page error log. It
  looked at the screenshots, found real bugs and fixed them. Examples: the title overlay ignoring
  the `hidden` attribute, a sprite-frame index bug, an over-strong blur at the top of the screen,
  and the end card covering the secret area.
- **A headless test harness for the music timing.** Kiro wrote a small test page that drives the
  sequencer directly and asserts that parts start exactly on bar heads (bar 1.0000, 2.0000), that
  a part is never added twice, and that previewed notes are flagged correctly before a light is
  lit.
- **Sub-agent.** When the agent's own shell stopped returning output, Kiro delegated a
  verification run to a sub-agent with a fresh shell.
- **Steering.** `.kiro/steering/product.md` and `.kiro/steering/tech.md` capture the rules that
  must not break: story order, "lights never go out", the dark alley, no jump scares, no build
  step, the HD-2D pipeline, the layer numbering and the test hooks. They are included in every
  Kiro request, so new features follow the same rules.
- `<Add anything else you used: specs, hooks, MCP, Kiro CLI, Crew. Only list what you really used.>`

## Challenges we ran into

- Keeping one song continuous while parts join at different moments, without ever restarting it.
- Making the game fully readable with the sound off.
- Making the puddle reflections convincing: each character is flipped about its own feet, and
  facades are flipped about the ground line.
- Keeping the "dark alley stays dark" promise while still giving it a payoff (the puddle world).

## Accomplishments we're proud of

- Zero asset files: every pixel and every sound is generated by code.
- The moment the chorus starts: string lights, windows full of dancers and the whole street
  singing.
- The child who only exists in reflections.

## What we learned

`<your own words>`

## What's next

- Let each resident offer two or three phrases to choose from, so every player builds a
  different song.
- A souvenir photo of your party at the end.

## Built with

html5, css3, javascript, web-audio-api, canvas, kiro

---

## Demo video plan (under 3 minutes)

**Easiest way:** open https://papicococo.github.io/after-rain-lantern-party/?demo=1 in Chrome,
press F11 for full screen, start recording (Windows: Win + Alt + R), then click Start.
The game plays itself for about 2.5 minutes with English captions and ends on a
"Built with Kiro" card. Stop recording on that card.

Record at 1920x1080 with sound on. Do not add any outside music; the game's own audio
is the soundtrack. The table below is what the demo shows, if you prefer to record by hand.

| Time | Show | Say / caption |
| --- | --- | --- |
| 0:00–0:15 | Title, then the dark alley with only rain | "After the rain, the alley seems empty." |
| 0:15–0:45 | Walk near pumpkin 1 (muffled beat), light it, skeletons jump in on the bar | "Each light adds a part to the same song." |
| 0:45–1:25 | Pumpkins 2–4, quickly. Show the puddle reflections | "Every puddle is a mirror." |
| 1:25–2:05 | Pumpkin 5: lights, camera sweep, windows, townsfolk singing, dance on the beat | "Light the fifth, and the whole town joins in." |
| 2:05–2:35 | The puddle child beckons, dive in, blue alley, sixth pumpkin, major-key ending | "Someone was only in the water." |
| 2:35–2:55 | Kiro: the steering files, a headless-Chrome screenshot, the timing test | "Built with Kiro, verified in a real browser." |

To jump straight to a scene while recording, use the test URLs:

- Before the finale: `index.html?start=1&lit=0,1,2,3&x=740&y=150`
- Puddle world: `index.html?start=1&lit=0,1,2,3,4&t=3&mirror=1&mx=388&my=80`

---

## Checklist before you submit

- [ ] Public GitHub repository that contains `.kiro/` at the root (and it is not in `.gitignore`)
- [ ] `LICENSE` shows as "MIT" in the repo's About section
- [ ] GitHub Pages is on and the game opens from the URL (test on a phone too)
- [ ] README has the Pages URL
- [ ] Video is under 3 minutes, public on YouTube, with no outside music
- [ ] Devpost form: category, description, Kiro write-up, all three links
