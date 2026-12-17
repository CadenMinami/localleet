# Calm solve screens: readable code and hints

**Intent:** the screens where Caden thinks (Solve, Hints, Reflection, Review) are calm and easy to read, and the game look stays where it motivates him (Path, celebrations, streak).

Source: Caden's feedback on Dec 17, plus the critique snapshot of the same day (24/40). He chose the following:
- **Look:** two styles, with the game look kept where it motivates him and a calm one where he thinks.
- **Scope:** his two complaints plus the critique's top five issues.
- **Order:** readability first, then run notes.

## Goals

1. **Code you can read in both themes.**
   - The editor's syntax colours come from the app's palette.
   - Every colour reaches at least 4.5:1 against the editor background.
   - Long lines wrap on a phone.
   - There are no fold arrows.
   - The current line gets a neutral tint, and only while he is typing.
2. **Hint replies you can read.**
   - Each question and its reply sit in their own card.
   - Reply text is weight 500 with lines of about 60 characters.
   - A new reply scrolls into view.
   - Outline returns real pseudocode, shown in a block styled like the editor.
3. **Text on bright fills is readable.** Labels on green, blue, purple and orange fills, and on the unit banners, are dark grey (at least 4.5:1). The active nav label in light mode also reaches 4.5:1. This settles the old white-versus-grey question as grey.
4. **Two styles.**
   - **Calm:** Solve, Hints, Results, Reflection and Review.
     - headings at weight 700 instead of 900, with a clear size step above body text;
     - flat cards, inputs and selects;
     - colour only for state (pass, fail, next);
     - the chunky bottom edge kept only on primary actions (Run, Submit).
   - **Playful:** Path, Home, Milestones, the celebration and the streak header stay as they are.
5. **Review sheet on a phone.** Below 768 px, each problem is a card showing:
   - title and difficulty;
   - next due date (still editable);
   - the "tripped on" tags;
   - notes (still editable).

   From 768 px up, the table stays.

## Non-goals

The other critique findings stay out of scope:
- search;
- the key row;
- XP for solved problems;
- the streak egg;
- the launch overlay;
- "Give up" placement;
- the rail active state;
- the raw Python error;
- the bouncy easing.

## Anti-goals

- Changing the Path or the celebration look.
- Losing any existing behaviour: the visualizer highlight, the key row, draft saving, editing on the Review sheet.
- Hints that contain working Python.

## Decided values (my calls, checked for contrast)

**Editor token colours:**

| Token | Light (on #ffffff) | Dark (on #1a2a31) |
|---|---|---|
| keyword (`def`, `return`, `in`, `for`…) | #8331c4, weight 600 (6.6:1) | #d6a8ff, weight 600 (7.7:1) |
| defined function or class name | #0a6a9c (5.9:1) | #7fd3ff (8.9:1) |
| string, number, `True` / `False` / `None` | #a0520a (5.7:1) | #ffc56b (9.5:1) |
| comment | #6b7780, italic (4.6:1) | #93a6b0, italic (5.9:1) |
| everything else | `--ink` | `--ink` |

**Other colours:**
- **Active line:** `--code-line` is `rgba(60,60,60,0.05)` in light mode and `rgba(241,247,251,0.05)` in dark mode, shown only while the editor has focus.
- **Inline code chip:** `--code-chip` is #f2f2f2 in light mode and #22343c in dark mode, with a 1 px `--line` border. It replaces the green wash in the statement and in hint replies.
- **Labels on bright fills:** `--on-bright` is #2b2b2b. It measures 6.8:1 on green, 5.8:1 on blue, 5.6:1 on purple and 6.5:1 on orange.
  - The builder checks red, and keeps white on red if red fails.
  - Gold already uses `--gold-ink`.
- **Active nav label:** #075f8a in light mode (6.1:1 on the blue wash).
