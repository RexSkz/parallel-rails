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

### Strong Dynamic Contrast (Listen First — Never Judge Density by `kiai` Alone)
- Respect the song's **actual audible energy**, not just the `kiai` flag:
  - **Quiet intros, ambient breakdowns, vocal/pad-only passages**: keep sparse with generous rests and flowing sliders so the player feels space and anticipation.
  - **Non-Kiai rhythmic verses & energetic bridges**: if the track still has a driving beat and clear rhythmic groove (even when `kiai: false`), maintain full, normal rhythmic density instead of artificially turning it into a sparse rest section.
  - **Gentle/melodic Kiai sections**: not every Kiai needs frantic rail switches — calm or melodic chorus halves can stay grounded with minimal/zero Bonus switches to create contrast before an explosive finale.
  - **Peak drops / Frenzy Kiai**: release full energy with rapid bursts, long continuous streams ("yudan"), syncopated tuplets, and bold rail switches.

### Burst Ladder, Long Streams ("Yudan" / 鱼蛋), and Off-Grid Syncopation
- **Escalate along the burst ladder**:
  1. **Triples (3-note), Quints (5-note), Septs (7-note)** for crisp rhythmic accents, fills, and call-and-response phrases.
  2. **"Yudan" (鱼蛋) — Long Continuous Streams**: extended uninterrupted 16th-note streams (9, 12, 16, or even cross-bar 24–40 notes). Do **not** reduce "yudan" to mechanically repeating `5+5+Bonus` every bar; vary stream lengths and internal orange/green weaves while keeping percussion musicality intact (Orange `1` = low "don" / kick / low tom; Green `0` = crisp "ka/cha" / snare / hi-hat / treble accent).
  3. **Stream-Into-Bonus Launch (鱼蛋直连 Bonus)**: run a long continuous stream straight into the final sixteenth right before a Bonus switch (zero unnecessary gap before the Bonus), so the player sprints at full speed directly into the warp launch.
- **Off-Grid Syncopation & Tuplets (High-Craft Difficulty)**:
  - **4-in-the-space-of-5 (Stretched Syncopation)**: take a 5-note span (e.g., `OOGGO` across slots `0, 1, 2, 3, 4` = 1 beat), keep the first and last `O` locked to the beat boundaries (`0` and `4`), and redistribute the middle into **4 evenly spaced notes (`O G G O`)** at `0, 4/3, 8/3, 4` sixteenths. Even though the inner notes sit off the 16th grid, the phrase locks on-beat and feels deliberately syncopated.
  - **Dense 4-in-the-space-of-3 (Compressed Breakbeat Tuplet)**: on breakbeats, snare rolls, or glitchy micro-fills, replace a 3-note burst span with **4 evenly spaced notes** compressed into that tight window (off-grid floating-point ms timestamps). This adds strong rhythmic character and raises technical difficulty.

### Natural Ending & Outro Restraint (Do NOT Over-Chart Fade-Outs)
- End the chart at the **natural musical resolution** (e.g., a **single final impact note** right when the last Kiai resolves into a fade-out, without trailing sliders if the music is already fading away).
- Leave quiet lingering reverb, fading echoes, or volume-faded synth outros un-charted so the song closes with poise and emotional resonance.
- Settle cumulative rail travel cleanly back to `0` by that natural ending note.

### Purposeful Sliders & High-Difficulty Slider Combos
- Whenever a sustained musical element (pad, strings, synth lead, bass glide, vocal hold) lasts **> 1/4 measure (> 1 beat)**, consider giving it a dedicated `Slider` (`type: 1`) instead of disconnected taps.
- Match slider color to musical register (warm bass/low pad → Orange `1`; airy lead/strings/bell/high vocal → Green `0`).
- **Slider-Combo Patterns** (always keeping ≥ 220–265ms tail release clearance):
  - **Classic**: `Burst + Slider + Burst` (e.g., 3-note or 5-note burst resolving into a slider, then launching into the next burst).
  - **Fast High-Difficulty**: `Burst + Slider + Single Note + Slider` — rapid alternation between burst, hold-release, precision single tap, and immediate re-hold dramatically elevates technical feel and difficulty.

### Expressive Bonus Rail-Switch Choreography
- **Hook-Synced Crisp `±1` / `±2` Switches**: use quick `±1` / `±2` rail shifts in tight, energetic grooves and hook entries (e.g., pre-drop scratch micro-flurry leading into a phrase-responsive Hook) so the rail breathes directly with the rhythm.
- **Micro-Switch Flurries**: 3–4 rapid consecutive switches on a buildup or scratch break (e.g., `-2 → +2 → -3`) deliver kinetic punch without needing BPM changes.
- **End-of-Section SDVX-Style Long Orbit Warp**: when a high-energy section concludes into a breathing gap or transition rest, use a single long-duration, large-`delta` switch (e.g., `delta: ±10` to `±18` spanning 0.5–2 measures) paired with the quartic ease-out curve — evoking the thrilling Sound Voltex sensation of the track sweeping a full turn across the viewport before landing cleanly on Beat 1.
- **Restraint Creates Impact**: keep calm sections and steady groove sections largely or completely switch-free (reserving switches for a final rocket launch or major section handoff) so high-energy Bonus choreography hits much harder.
- **High-Energy Kiai Variation (`5 + 5 + 3-note space`)**:
  Still a great occasional accent on a 16th-note measure grid (`16` slots = `5 + 1 + 5 + 1 + 3 + 1`: slots `0..4` = 5 notes, slot `5` = rest, slots `6..10` = 5 notes, slot `11` = rest, slot `12` = Bonus spanning `3` sixteenths, slot `15` = rest) — mix it with true long streams, triples/quints/septs, and tuplets rather than overusing it.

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
