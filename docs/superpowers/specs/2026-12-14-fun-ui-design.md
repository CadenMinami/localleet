# Fun UI: duck, bright map, celebrations, reflections

**Intent:** practising feels like a game you want to come back to, the way Duolingo does: bright, bouncy, and rewarding. Every solve is safely recorded and leaves a note that helps the next redo.

## Why

Caden found the current UI flat. It has small grey nodes on near-black, no motion, and nothing happens when you pass. He also wants a solve to land on the tracker without an extra step. And he wants a place to write down what he thought of a problem and what he missed, so redos build on the last attempt.

## Goals

- **Bright, chunky look on every screen.** Buttons are 3D: a solid bottom edge that presses in when tapped, with a bounce on press.
- **A duck companion** (the "big-eyed" design, front-facing) that grows with the streak and shows a mood.
- **A winding-path map** as the default, with a switch at the top to a unit-card view.
- **A celebration when a problem passes,** plus smaller ones for milestones.
- **Saved the moment it passes.** The rating is pre-picked and can be changed.
- **A reflection after each attempt.** It shows again the next time the problem comes up, and in the review sheet.

## Non-goals

- Sound and vibration. Caden ruled them out: motion only.
- Changes to running code, sync, hints, or the review-gap rules (failed 1 day, shaky 3 days, easy doubling from 7 days).
- New problems (that's Plan 2).

## Anti-goals

- **Motion that slows you down.** Celebrations must be skippable: a tap anywhere jumps to the end. Nothing blocks the editor.
- **Anything that breaks offline.** No new network fetches; fonts and art are bundled.
- **Motion when the OS "reduce motion" setting is on.** With it on, everything is still and instant.

## Approaches considered

- **A. Hand-built CSS animations with an inline-SVG duck (picked).** No new runtime dependency, light offline, follows reduce-motion, and easy to change.
- **B. An animation library (Motion).** Smoother springs, but 30–60 KB more on every device for an effect A gets close to.
- **C. Lottie or Rive character files.** The richest result, but it needs professionally made animation files and a player library. It's a later upgrade if the duck becomes beloved.

## Decided with Caden

### Duck

The duck is drawn in inline SVG. Its stage follows the current streak:

| Streak | Stage |
|---|---|
| 0 | Egg |
| 1–2 | Cracked egg with eyes |
| 3–6 | Duckling |
| 7–29 | Duck |
| 30+ | Duck with a crown |

Its mood, checked in order:

| Mood | When |
|---|---|
| Sad | The streak just broke |
| Happy | The daily goal is met today |
| Sleepy | After 20:00 local time, with nothing solved today |
| Waiting | Otherwise |

The duck replaces the streak icon in the header, next to the streak count. On the map, it sits beside the next problem.

### Map

- **Winding path:** chunky round nodes zigzag down the screen, with a coloured banner per unit.
  - Done nodes are gold, the next one is green and pulses with a bouncing START tag, problems due for review are blue, and locked or not-yet-written ones are grey.
  - Units after the current one fold into a single line each (🔒 name, n / total) that expands on tap.
- **Unit cards:** one card per unit with a progress bar and a grid of the same nodes. An "Up next" strip with the duck sits at the top.
- **The switch at the top** flips between the two and is remembered per device (localStorage). It is a viewing preference, so it isn't synced.

### When a problem passes

1. The attempt is saved immediately.
2. The celebration screen plays:
   - the duck pops in and jumps;
   - confetti bursts;
   - "Solved!" bounces in;
   - three stat boxes rise in one after another: **XP gained**, **streak**, and **daily goal**.
3. The reflection screen follows.

### Reflection screen

- **"✓ Saved to your review sheet".**
- **How did it feel? Easy, Shaky, or Failed,** with the next-review gap under each.
  - **Pre-picked from the hints used:** none → Easy; a nudge or the approach → Shaky; the outline → Failed.
  - **Tapping another rating** changes the schedule.
- **What tripped you up?** Multi-select tags: Didn't see the pattern, Edge case, Off-by-one, Too slow, Syntax / Python, Nothing!
- **What did you miss?** Short free text.
- **Key idea to remember:** short free text.
- **All optional,** and saved as you type. Continue goes back to the path.

### Next time the problem opens

When the problem has an earlier reflection, a "Last time" card sits above the statement:
- the date and rating;
- the tags and what you missed;
- the key idea, collapsed behind a tap so it isn't a spoiler.

### Review sheet

It gains columns for the latest reflection's tags and "missed" text. The existing free-form notes column stays.

### Look

- **Light theme:** white background, bright accents, and a rounded font (Nunito, bundled via `@fontsource/nunito` so it works offline).
- **Dark mode:** follows the OS setting, with the same bright buttons on a dark background.
- **Palette:**

| Colour | Hex | Used for |
|---|---|---|
| Green | #58cc02 | next node, primary buttons |
| Gold | #ffc800 | done nodes, XP |
| Blue | #1cb0f6 | review |
| Orange | #ff9600 | streak |
| Red | #ff4b4b | failing tests only |
| Purple | #ce82ff | level-up |

- **Smaller celebrations:**
  - **duck stage-up:** the egg cracks or the duck grows, shown as a full-screen moment on the next app open after it happens;
  - **unit finished:** its banner flips to gold with a burst;
  - **daily goal met:** a ring fills with a pop.

## Data changes (the parts the builder can't guess)

- **Rating changes after saving.** Attempts stay append-only. A later change of rating is written to KV `rating:<attemptId>` = `"easy" | "shaky" | "failed"`, and the newest write wins. `reviewState` uses the override when present. XP is unaffected, because it depends on hints, not rating.
- **Reflections.** Saved in KV `reflect:<attemptId>` = `{ tags: string[], missed: string, keyIdea: string }`. Each attempt has its own, so history across redos is kept. Like other KV, they sync through the Mac.
- **Saving on pass.** A passing Submit calls `record(true, suggestedRating)` at once. The old "asking" step is gone.
- **Giving up** still records a failed attempt. It then shows the same reflection screen without the celebration, with the rating fixed at Failed.

## Calls I made (check these)

- The reflection screen also appears after giving up, because a failed try is when "what I missed" matters most.
- The rating is pre-picked from the hints used: none → Easy, a nudge or the approach → Shaky, the outline → Failed.
- Mood thresholds: sleepy after 20:00; sad only on the first day the streak reads 0 after a streak of 2 or more.
- The map-view choice is stored per device, not synced.
- Celebrations can be skipped with a tap.

## Left to the builder

- Exact SVG paths and poses, colours inside the palette, and animation timings (the mockups in `.superpowers/brainstorm/` are the reference).
- Spacing, sizes, and dark-mode tones.
- How each existing screen (Solve, Problems, Review, Settings) adopts the chunky style.
