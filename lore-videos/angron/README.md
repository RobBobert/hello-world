# Angron: "They put nails in his brain" (lore short)

A 9:16 Warhammer 40k lore short in the same style as the Sanguinius short: a distress signal on the Imperial
map, a legion slider that lands on **XII · Angron / World Eaters**, then his backstory from Nuceria to the
naming of the World Eaters. It runs 92.9 s at 1080x1920, 30 fps.

Final video: `angron_lore_short_v2.mp4` (v1 is in git history as `angron_lore_short.mp4`)

## Rebuild

```bash
cd lore-videos/angron
python3 build_timeline.py                                          # VO sentence cuts -> build/timeline.json
NODE_PATH=/opt/node-tools/node_modules node render.js --cues-only  # export SFX cues + music sections
python3 audio.py                                                   # score + SFX + VO mix -> build/mix.wav
NODE_PATH=/opt/node-tools/node_modules node render.js --workers 4  # frames -> build/video_silent.mp4
ffmpeg -i build/video_silent.mp4 -i build/mix.wav -c:v copy -c:a aac -b:a 192k -shortest angron_lore_short_v2.mp4
```

Preview single frames with `node render.js --stills 3,12.5,40` (written to `build/stills/`).

Requirements: Node with Playwright and Chromium, ffmpeg, Python 3 with numpy and scipy.

## How it fits together

| File | Role |
|---|---|
| `assets/vo_angron.mp3` | Voiceover (ElevenLabs, voice "Adrian", model eleven_v4) |
| `assets/vo_words.json` | Word timestamps from faster-whisper, used to time captions and hits to words |
| `build_timeline.py` | Cuts the VO into 33 sentence clips at silences and spaces them out; every scene, caption and sound cue is timed from these clips |
| `src/lib.js` | Canvas helpers, the sticker-style character rig (blue outline, ink lines) and all characters, props and legion glyphs |
| `src/scenes.js` | Every scene, the captions, and the SFX and music cue lists |
| `render.js` / `src/render.html` | Deterministic frame renderer: headless Chromium draws each frame and pipes it to ffmpeg |
| `audio.py` | Procedural score and sound design, VO leveling and compression, ducking, then loudness-normalised to -14 LUFS |

The score and the sound effects are synthesised in `audio.py`, so there is no licensed music. The fonts (Oswald,
Cinzel, Anton) are SIL Open Font License. The avatar and @AVANZO.TV handle on the end card are taken from the
reference short.

To change a line, regenerate the VO, update the cut points in `build_timeline.py` (silence-based, see
the comments there) and re-run the steps above. Scene timing follows automatically.

## Lore notes

The script stays close to the established story (*The Primarchs* / *Betrayer* / *The Ghost of Nuceria* era):

- His pod fell on Nuceria. Slavers took him, and the High Riders' fighting pits of Desh'ea made him a gladiator.
- The Butcher's Nails dulled every feeling but rage and rewarded only violence.
- He broke out with his fellow gladiators and fled into the mountains. The High Riders' armies cut the group
  down to a few dozen. "Hundreds became fifty" is a simplification, and sources give different counts.
- The Emperor came on the eve of the last battle and offered him the legion. Angron refused, and the Emperor
  took him off Nuceria anyway (shown as a teleport flash; summaries say "spirited away" more often than
  "teleported"). His brothers and sisters died without him.
- He woke on the War Hounds' flagship and killed the officers sent to greet him. The named officer, Legion
  Master Gheer, comes from fandom summaries.
- His sons took the Nails to be like him, and he renamed the War Hounds the World Eaters.

The pre-Heresy colours (white with blue) are used for the War Hounds and World Eaters marines. Nuceria's
position on the galaxy map is stylised.

## Changelog

- **v2**: Rage veins: a fixed, branching vein network drawn on Angron's head (and forearms) so it moves with
  him. The veins start at the Nails, creep in during the pain beat, then surge, glow and pulse outward on
  every heartbeat once the rage hits. His skin flushes red from the crown and steam rises off his scalp.
  He trembles with a fine tremor in the pain, shakes violently in the rage and jolts on each heartbeat,
  which speeds up from 0.62 s to 0.40 s once the rage takes him. "EXCEPT RAGE." shakes too. The veins and
  tremor carry into the chain break (he shakes harder until the chains snap), the refusal, the War Hounds
  hall and the sons scene.
