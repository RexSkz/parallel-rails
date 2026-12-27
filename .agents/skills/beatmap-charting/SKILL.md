---
name: beatmap-charting
description: >-
  Use this skill when creating, revising, or auditing Parallel Rails (.pr)
  beatmaps for songs in game/songs/. Covers audio listening, timing-point sync,
  percussion-based color mapping, slider/bonus choreography, engine playability
  constraints, validation, and static/cloud preview workflow.
---

# Parallel Rails Beatmap Charting Skill

This skill codifies the musical design principles, engine constraints, and
verification workflow for authoring high-feel `.pr` beatmaps in Parallel Rails.

---

## 1. Pre-Charting Checklist

1. **Sync Timing Points from BOTH local & cloud**:
   - Inspect the local static chart at `game/songs/<songId>/<songId>.pr`.
   - Also check the Cloudflare D1 API at
     `https://parallel-rails-api.rexskz.info/api/beatmaps/<songId>` — the user
     frequently edits and saves updated Timing Points (especially Kiai start/end
     markers) to the cloud before requesting a chart.
   - Always preserve the latest authoritative `timingPoints` array (`bpm1000`,
     `pos1000`, `metronome`, `kiai`).

2. **Listen to the full audio before placing a single note**:
   - Use `read_file` on `game/songs/<songId>/<songId>.mp3` (with `AudioOptions`)
     to actually hear the track from start to finish.
   - Map out the song structure by **Measure Number (`M1`, `M2`, ...)**,
     where `M1` begins at the first non-inferred timing point (`Tick.getMeasureNumber()`):
     - Beat length: `beatMs = 60_000_000 / bpm1000`
     - Measure length: `measureMs = beatMs * metronome`
     - 16th-note tick: `tickMs = beatMs / 4`
     - Timestamp formula: `Math.floor(tp.pos1000 + tickIndex * (beatMs / divisor))`
   - Note every structural cue: intro, percussion entries, basslines, melodic
     leads, sustained pads/strings/vocals, risers/sweeps, breakdowns, Kiai drops,
     fills, and outro decay.

---

## 2. Beatmap JSON Schema & Sound-to-Color Mapping

Every `.pr` file contains `{ "timingPoints": [...], "hitObjects": [...] }`.

### Color Convention (CRITICAL — match hit sounds & Taiko intuition)

| `color` | Visual | Keys | Synthesized Hit Sound (`Audio.ts`) | Musical Role |
| :---: | :--- | :--- | :--- | :--- |
| `1` | **Orange** | `F` / `J` (inner) | Punchy electronic sub-bass thump | **Low-end**: Kick drum, bass pulse, downbeats (Beats 1 & 3), heavy accents |
| `0` | **Green** | `D` / `K` (outer) | Crisp crystalline high-frequency snap | **High-end**: Snare, clap, hi-hat, rimshot, upbeats (Beats 2 & 4), sparkly treble motifs |

> **Warning**: Legacy internal variable names in `SceneGaming.ts` are historically
> inverted relative to visual colors (`greenPressed` = F/J = Orange `color: 1`;
> `orangePressed` = D/K = Green `color: 0`). Always author `.pr` JSON strictly
> using **`color: 1` = Orange (low/F,J)** and **`color: 0` = Green (high/D,K)**.

### HitObject Types

1. **Tap Note (`type: 0`)**
   ```json
   { "type": 0, "pos1000": 436, "color": 1 }
   ```
2. **Slider (`type: 1`)**
   ```json
   { "type": 1, "pos1000": 18500, "color": 1, "last": 902 }
   ```
   - `last`: hold duration in milliseconds.
   - Sliders have **both head and tail judgements** (`slider` chord on press,
     `sliderRelease` chime on timely release at `pos1000 + last`).
3. **Bonus Rail Switch (`type: 2`)**
   ```json
   { "type": 2, "pos1000": 45200, "delta": -2, "duration1000": 451 }
   ```
   - Hit with `Space` (ascending warp triad sound). Even if missed, the rail
     still switches (preserving combo); hitting it grants bonus points.
   - `delta`: integer rail offset (`> 0` shifts downward, `< 0` shifts upward).
   - `duration1000`: visual rail-switch animation duration in ms. Uses a dramatic
     quartic ease-out curve `1 - (1 - t)^4` (`WindowHitObjectLayout.ts`), so
     switches launch briskly and brake smoothly tangent to the target rail.

---

## 3. Musicality & Charting Principles

### Percussion Theory First
- **4/4 Groove Backbone**: In standard 4/4 grooves, anchor **Beats 1 & 3 with
  Orange (`1`)** and **Beats 2 & 4 with Green (`0`)** unless a clear syncopated
  bass/snare pattern dictates otherwise. Players should immediately feel the
  kick-snare pocket through the orange/green sounds.
- **Natural Drum Fills**: End 4-bar / 8-bar phrases with intuitive fills — e.g.,
  snare triples (`0, 0, 0`) or low-to-high tom-snare rolls (`1, 1, 0, 0, 0`) —
  that resolve cleanly onto Beat 1 **Orange (`1`)** of the next section.
- **Buildups**: Escalate subdivision step-by-step (quarters → eighths →
  sixteenths or double-kick + Bonus launch) leading into drops and Kiai sections.

### Strong Dynamic Contrast (Do NOT Flatten Density)
- Respect the song's loud/quiet contour:
  - **Quiet intros, breakdowns, ambient pads**: keep sparse with generous rests
    and flowing sliders so the player feels space and anticipation.
  - **Verses / grooves**: steady, playable rhythmic pockets that track bass,
    hi-hats, and vocal/melodic hooks.
  - **Drops / Kiai**: release full energy with denser patterns, rapid streams,
    call-and-response bursts, and bold rail switches.

### Natural Ending & Outro Restraint (Do NOT Over-Chart Fade-Outs)
- End the chart at the **natural musical resolution** (e.g., the final chord
  hit, final cadence, or first exhale after the last Kiai), NOT by forcibly
  filling every audible tail or volume fade-out until silence.
- Leave quiet lingering reverb, fading piano echoes, or volume-faded synth
  outros un-charted so the song closes with poise and emotional resonance.
- Settle cumulative rail travel cleanly back to `0` by that natural ending bar.

### Purposeful Sliders
- Whenever a sustained element (pad, strings, synth lead, bass glide, vocal
  hold) lasts **≥ 1/2 measure (≥ 2 beats)**, prefer a `Slider` (`type: 1`) over
  disconnected taps.
- Match slider color to musical register (warm bass/low pad → Orange `1`;
  airy lead/strings/bell/high vocal → Green `0`).

### Expressive Bonus Rail-Switch Choreography
- **Micro-Switch Flurries**: 3–4 rapid consecutive switches on a buildup or
  pre-entry bar (e.g., `-1 → +2 → -2 → +1`) deliver kinetic punch without needing
  BPM changes.
- **Mega-Warp Sweeps**: During 1–2 measure risers, filter sweeps, or dramatic
  transitions, a single large-`delta` switch (e.g., `delta: +12` to `+20` or
  `-12` to `-20` spanning 1–2 full measures) pairs with the quartic ease-out
  curve for a signature rollercoaster thrill that lands seamlessly on Beat 1.
- **High-Energy Kiai Burst (`5 + 5 + 3-note space`)**:
  On a 16th-note measure grid (`16` slots = `5 + 1 + 5 + 1 + 3 + 1`):
  - Slot `0..4`: 5 rapid notes (e.g. `fjfjf` = `1,1,1,1,1` or alternating)
  - Slot `5`: 1 sixteenth rest (`_`)
  - Slot `6..10`: 5 rapid notes (e.g. `dkdkd` = `0,0,0,0,0` or alternating)
  - Slot `11`: 1 sixteenth rest (`_`)
  - Slot `12`: Bonus (`duration1000` = 3 sixteenths, covering slots `12..14`)
  - Slot `15`: 1 sixteenth rest (`_`) before next bar's Beat 1.
- **Subtle Groove Switches**: Use `±1` or `±2` switches at phrase boundaries
  (every 4–8 bars) to mirror harmonic lifts or drops.

---

## 4. Engine Playability & Safety Constraints

Always verify these hard constraints before shipping a chart:

1. **Monotonic timestamps**: `hitObjects` strictly sorted by ascending `pos1000`
   with zero duplicate timestamps.
2. **Slider tail release clearance**: Because sliders enforce tail-release
   judgement (`±220ms` window), leave at least **≥ 220–300ms** between
   `slider.pos1000 + slider.last` and the next object's `pos1000`.
3. **Bonus switch clearance**: Ensure `bonus.pos1000 + bonus.duration1000 <= next.pos1000`
   (ideally with at least one subdivision gap; `SceneGaming.ts` unlocks input
   within `160ms` of an imminent note so tight `5+5+3-note space` bursts remain
   responsive without eating inputs).
4. **Playable density**: Keep 16th-note bursts comfortable for the track's BPM
   (e.g., at 130–145 BPM, 16ths are `103–115ms` and flow great; above 170 BPM,
   keep 16th bursts to 3–5 notes unless intentionally climactic).
5. **Valid audio bounds**: First object `>= 0` (usually `>= tp[0].pos1000`);
   last object ends before audio duration ends.

---

## 5. Validation & Preview Workflow

1. Run the bundled validator script on the generated `.pr` file:
   ```bash
   node .agents/skills/beatmap-charting/scripts/validate_beatmap.mjs game/songs/<songId>/<songId>.pr
   ```
   Confirm zero errors (and review any warnings about clearances, color balance,
   downbeat alignment, or rail travel).
2. Run project checks (`pnpm lint`, `pnpm typecheck`, `pnpm build`) if any code
   changed, then commit and push to `main`.
3. **Safe Preview Without Overwriting Cloud D1**:
   - Direct the user to `https://parallel-rails.rexskz.info/?source=static` to
     playtest or inspect the static `.pr` chart measure-by-measure in the Editor.
   - Once satisfied, the user can press `Ctrl+S` / `☁ 保存` inside the `?source=static`
     Editor to promote the chart to Cloudflare D1.
