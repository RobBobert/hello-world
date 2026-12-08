# Angron: "They put nails in his brain" (lore short)

A 9:16 Warhammer 40k lore short in the same style as the Sanguinius short: a distress signal on the Imperial
map, a legion slider that lands on **XII · Angron / World Eaters**, then his backstory from Nuceria to the
naming of the World Eaters. It runs 105.9 s at 1080x1920, 30 fps.

Final video: `angron_lore_short_v36.mp4`, cover image `angron_thumbnail.png`. Earlier versions are in git history: v1 as `angron_lore_short.mp4`, v2 as
`angron_lore_short_v2.mp4`, v12 as `angron_lore_short_v12.mp4`, v22 as `angron_lore_short_v22.mp4`, v32 as `angron_lore_short_v32.mp4`, v33 as `angron_lore_short_v33.mp4`, v34 as `angron_lore_short_v34.mp4`, v35 as `angron_lore_short_v35.mp4`. The other versions were never committed as video, but
each one rebuilds from its commit (see the Changelog).

## Rebuild

```bash
cd lore-videos/angron
python3 build_timeline.py                                          # VO sentence cuts -> build/timeline.json
NODE_PATH=/opt/node-tools/node_modules node render.js --cues-only  # export SFX cues + music sections
python3 audio.py                                                   # score + SFX + VO mix -> build/mix.wav
NODE_PATH=/opt/node-tools/node_modules node render.js --workers 4  # frames -> build/video_silent.mp4
ffmpeg -i build/video_silent.mp4 -i build/mix.wav -c:v libx264 -preset slow -crf 22 -tune film -pix_fmt yuv420p \
  -c:a aac -b:a 192k -shortest -movflags +faststart angron_lore_short_v36.mp4
```

`./make_version.sh v22 55.8 8` runs all of that in one go: audio and video in parallel, then the mux and an 8-second
preview clip from 55.8 s. The output goes to `build/versions/` and is not committed. A full render takes about
7 minutes with 4 workers. The per-figure lighting passes are most of that.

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
| `audio.py` | Procedural score and sound design, VO leveling and compression, ducking, bus glue, then two-pass loudness normalisation to -14 LUFS / -1 dBTP |
| `make_version.sh` | Builds one numbered version plus a preview clip into `build/versions/` |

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

v3 to v36 are cumulative. Each builds on the one before. Tags could not be pushed, so the commit for each
version is listed instead. Check out the commit and run `./make_version.sh vN` to rebuild that version.

- **v3** (`43e8ddb`): Fight choreography. Keyframed poses with hit-stop (the animation freezes for a few frames
  on contact, then catches up). Anticipation, swing, follow-through and recovery on every blow. Swing trails,
  squash and stretch, afterimages on Angron's leap. The arena fight is re-blocked into three readable exchanges
  (charge, chain whip, axe). The hall backhands and the chain break are rebuilt the same way.
- **v4** (`2179039`): Impact effects. Impact bursts, ground cracks, debris, dust rings and blood. One-frame
  inverted impact frames, radial speed lines, zoom kicks, a camera shove in the direction of the hit, and an
  RGB split on the heaviest blows.
- **v5** (`eba62b2`): Fight audio. Layered hits: swish, crack or metal clang, sub thump, music stab, debris and
  a crowd swell. A short silence just before each big hit, a drum roll into the axe, and body falls. The arena
  music bed is thinned so the hits land.
- **v6** (`7177012`): Emperor redesign. A taller figure with tiered pauldrons, gorget, breastplate, aquila,
  flared tabard, rippling cape, long hair and a laurel wreath. Rotating halo, gold aura, god-rays on the
  descent, a landing shockwave, and psychic lightning when he takes Angron.
- **v7** (`fa695ca`): Dynamic lighting. Each scene has a light source (sun, pod fire, surgical lamp, red rage
  underlight, campfire flicker, the Emperor's beam, the ship's window). Every figure gets a soft shadow band
  away from the light and a rim light toward it. Hits flash the fighters.
- **v8** (`a8b5666`): Cast shadows, light shafts, fog. Shadows on the ground away from the light. Sun and
  window shafts with dust motes, and fog layers. In the rage scene his underlit shadow looms on the wall and
  swells with each heartbeat.
- **v9** (`e603bf3`): Textures. Sand, stone, snow sparkle, riveted metal hull panels, halftone dots in figure
  shadows, a paper texture over the frame and light film grain.
- **v10** (`639e661`): Rage, second pass. A red aura pulsing with his heartbeat. A roar when the chains snap
  and on each kill, with red afterimages. Red light off Angron onto the marines and a throbbing red vignette.
  A synthesised growl, tinnitus and a sub drone under the Nails' pain.
- **v11** (`d04aa86`): Secondary motion. Breathing and blinking on every figure, a slow camera push-in with
  handheld drift, and a light leak on every cut.
- **v12**: Final grade and master. Selective bloom (only real highlights: gold, fire, beams, glowing eyes). A
  touch more contrast and saturation with warm mids. Audio master: a wider score, bus glue compression, sub
  cleanup and air, and two-pass linear loudness to -14 LUFS / -1 dBTP with no pumping. The final encode is
  CRF 22 (about 57 MB).
- **v13** (`0821683`): Cleanup and readability. The dove (one of the feelings the Nails shatter) is redrawn so it
  no longer reads as a fish. Shading masks leave out the Nails, weapons and chains, so they stop carving holes in
  the shadow on his head. The hall kills are staggered: clean hit and flash first, the roar on the follow-through.
- **v14** (`c0fee0d`): Elbows and fists. Arms bend at the elbow as one jointed stroke, with fists that have
  knuckles. Veins and weapons follow the forearm. Used for the rage tremor, the haul on the chains, the cocked
  backhands, the folded arms of the refusal, the Emperor's offering hand and the sons' fists.
- **v15** (`e09c030`): Knees, stance and weight. Two-bone legs with knee solving: crouches keep the feet planted,
  stances widen, feet lift for lunges, landings and leaps. A shorter kilt with a swinging flap so the knees read.
- **v16** (`f21b9ba`): Fight re-animation. The axe and spear arms work from the elbow: blocks fold, wind-ups
  cock and hold for a beat, strikes snap straight at contact. Smear trails follow the real hand and weapon head.
  Punch-in cut-ins on the charge, the axe kill and both backhands.
- **v17** (`1a0e095`): Facial acting. A continuous face rig: brow from grief to fury with tremor, narrowing lids,
  a jaw that opens by degrees into a roar, clenched jaw muscles, running sweat, darting eyes, spit on the big
  roars. Angron meets the Golden Stranger in wary awe and hardens at the refusal; the Emperor warms, turns stern,
  then sets his will.
- **v18** (`2ba03e9`): Word-synced captions. Each caption word appears on the voice-over's own timing, and the
  word being spoken is lit and slightly larger. The layout never shifts.
- **v19** (`06c4dfa`): Depth. Background layers slide against each other as the camera follows the action, and
  blurred foreground objects frame the shots: spear, shield and stake in the arena, a pillar passing in the hall,
  rock and pine on the mountain path, big out-of-focus snowflakes.
- **v20** (`ff61bd6`): The crowd and the extras act. The stands jump in a wave from each hit and throw fruit,
  coins and bones after the kill. Marines recoil from the backhands, freed rebels hop and shout, rebels shield
  their eyes from the Golden Stranger and reach after Angron, the fallen drop into the snow, and the sons buckle
  at each Nail before rising into a stance.
- **v21** (`e61e42f`): Sound, second pass. Foley: footfalls, shackle rattles, chains straining before the break.
  Angron gets a brass motif (D, A, B-flat over timpani) on the arena kill, after "rage", at the break and under
  the end card. The Emperor gets a choir, which returns as an open fifth over the loss music when he takes
  Angron. The themes dip less under the voice than the bed does. Stingers mark five story turns.
- **v22** (`c823670`): Bug sweep and final master. Foreground blur is worked out at half resolution: a blur filter on the
  full-size canvas cost up to 230 ms a frame, now about 16 ms with the same look, so a full render takes
  about a third less time (615 s down to 420 s). Beat labels finish fading before the cut. The final encode is CRF 22 (about 58 MB), -14 LUFS with
  the true peak at -0.5 dBFS after AAC (v12 went 1.2 dB over).
- **v23** (`5124c31`): The arena kill. The axe lodges in the gladiator's chest; blood pulses from the wound in
  three spurts while Angron braces, then he rips it out to a gush, the crowd cheers and the body falls.
  New `gore`, `spurt` and `rip` sounds.
- **v24** (`16a826a`): Oenomaus. A second take of the narration (appended to `assets/vo_angron.mp3` at 73.16 s)
  re-voices "His masters wanted more" and adds: they ordered him to kill Oenomaus, the gladiator who raised
  him like a son; he refused; so they drove in the Nails and set him on Oenomaus anyway. New scenes: the
  order in the arena, a sepia flashback of Oenomaus with the boy, the dropped axe, and a red-silhouette frenzy
  in which Angron kills him. The voice says "Inomius"; it was the closest of four takes.
- **v25** (`436f16e`): The legion slider holds on Angron's icon for a hedged fan reading: "Some say he was made
  to be a peacemaker. They turned him into a monster." The icon turns red on the second line. It is worded
  as a theory because it is one; it is not established canon.
- **v26** (`c1ed8d2`): Acting in the Oenomaus scene: a thumbs-down from the royal box on "kill", Angron's axe
  hand and brow trembling under the order, Oenomaus breathing and nodding at the refusal, a raised fist.
- **v27** (`9de198d`): A sideways follow-pan (a new `pan` scene option) keeps the gladiator's and Oenomaus's
  falls in frame. The arena sand and the frenzy backdrop are widened so the pan never shows an edge.
- **v28** (`40d25c5`): Sound for the new beats: a war drum under the order, a music-box theme for the
  flashback, boos at the refusal, driving drums under the frenzy.
- **v29** (`2733021`): Sync check by speech recognition on the final mix: 213 of 215 words land on their
  captions (median offset 0.0 s). Name tag changed to "The only father he knew"; the frenzy silhouettes are
  separated by tone.
- **v30** (`5f94e0d`): Bug sweep: every 0.2 s of the timeline rendered headless with no script errors or blank
  frames; -14.0 LUFS integrated, -0.5 dBFS true peak. Softer brows on the child in the flashback, smaller
  dust puff under the dropped axe.
- **v31** (`4600b20`): After the rip-out the stands stay on their feet, fists pumping, through the cheer.
- **v32** (`14d1788`): Final master, CRF 22 (about 66 MB), 108.5 s.
- **v33** (`b3de60f`): No halftone dots in the shading on any figure, in any scene; the shade band is now flat. The arena
  fight is framed 70 px further left so the gladiator stays in frame during the charge, with the stands widened
  to cover the pan. Final master, CRF 22 (about 66 MB).
- **v34** (`ac8c575`): The peacemaker idea is now spoken, not silent text under the slider: "Some say he was born for
  peace. They made him a monster." (take E, appended to the VO at 87.84 s), captioned at the top like every
  other line, with the icon turning red on "monster". Final master, CRF 22 (about 67 MB), 111.1 s.
- **v35** (`fb9cfd7`): The peacemaker line is removed entirely (spoken and on screen) and the slider is back to its
  original short hold. Take E stays at the end of `assets/vo_angron.mp3` but no clip uses it. Final master,
  CRF 22 (about 65 MB), 105.9 s.
- **v36**: Thumbnail in the last 2 seconds (a rage close-up under "They put nails in his brain"), so it can be
  picked as the cover frame; also exported as `angron_thumbnail.png`. The axe Angron drops at the refusal is
  now drawn with the same `propAxe` as the one in his hand (it used to turn into a scythe-like shape); it slips
  from his grip, lands blade-first and tips over. Final master, CRF 22 (about 66 MB), 105.9 s.
