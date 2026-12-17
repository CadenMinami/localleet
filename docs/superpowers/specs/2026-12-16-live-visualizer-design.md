# Live visualizer: design

## Intent
While Caden is still thinking and writing, he can watch his own code run as moving
pieces, so he sees what it does instead of imagining it.

## Why
The first visualizer is a slideshow you start by hand: record, then step. Values
blink from one picture to the next, and Code and Visualize can't be on screen
together on desktop. Caden asked for two things: it should be live as he writes,
and things should physically move. A throwaway demo
(`.claude/plans/live-visualizer-demo.html`) settled the motion and the look.

## Goals
- The animation replays on its own about half a second after typing stops.
- On desktop the animation and the editor are on screen together, and the line
  being run is lit in the real editor.
- Values move: a copy flies from where it was read to where it is stored; pushes
  drop in, pops lift off, swapped boxes cross over, pointers glide, compared values
  light up together.
- A one-line narration says what just happened, spoken by the duck.
- The look matches the demo: solid tiles with a darker bottom edge, variables as
  name-over-value cards, maps and sets as a dark tray, gold for moving values,
  blue for the pointer and its box, green for the returned answer.
- Works on any code the user writes, on the phone layout, offline, and with
  reduced motion.

## Non-goals
- Flights inside linked lists and trees (re-linking nodes). They get the new look
  and gliding pointers; moving nodes is a later project.
- Class ("design") problems. They still show "coming later".
- Hand-made animations per problem.

## Anti-goals
- A live run must never block or break Run and Submit.
- A half-typed line must not wipe the animation or flash errors while typing.
- Never show a move that did not happen. When the source of a value is unclear,
  the value appears in place with a pop instead of flying from a guess.

## Approaches
1. **Live view plus moves worked out from the trace (chosen).** Keep the existing
   tracer and scenes. Add a pure function that compares two neighbouring scenes and
   the line that ran, and returns a list of moves. A thin layer plays the moves
   between the drawn elements. Works for any code, and the logic is testable
   without a browser.
2. **Smooth the existing tab only.** Cheaper, but no live view, and still a slideshow.
3. **Hand-made animation per problem.** Prettiest, but shows a model answer, not
   the user's own code.

## How it works

### Live recording
- A hook watches the editor text. 500 ms after the last change, if the Visualize
  pane is in sight and no Run or Submit is in progress, it records the selected
  example.
- A live recording gets 3 seconds, not 10, before Python is restarted, so a
  runaway half-typed line costs little. Run and Submit always win: a live
  recording is skipped while they run and its result is dropped if they start.
- The tracer's existing limits (2000 steps, size caps) already stop endless loops.
- If the code does not load or records no steps, the last good animation keeps
  playing with a quiet note: "Showing your last version that ran" plus the error
  line. The very first time, the note stands alone.
- The "Watch it run" button goes away. The example picker stays.

### Moves
`buildMoves(before, after, lineText)` returns what happened between two scenes.
`lineText` is the source line that just ran. Kinds of move:
- **fly**: a copy of a value travels from one place to another.
- **enter / leave**: a box drops in or lifts off (append, pop, new or deleted entry).
- **swap**: two boxes of one array exchange places.
- **look**: places light up together (the operands of an `if` or `while`).
- **find**: a membership test (`x in seen`): the matching entry glows green, or
  the container shakes when it is absent. Decided from the values, not from which
  branch ran.
- **answer**: returned values fly into the result.

Where a stored value came from is worked out in this order:
1. A name or subscript written on the line (`n`, `nums[i]`) whose value equals
   the stored value: fly from it.
2. Otherwise, if the line computes it from names that are drawn (`target - n`):
   fly from each of them and show the sum as a small badge ("13 − 8").
3. Otherwise nothing flies; the value pops in where it lands.

Each move also yields the narration sentence ("n takes nums[1]", "need = 13 − 8 = 5",
"seen[8] = 1", "is 5 in seen? no", "return [1, 3]").

### Playing
- A director plays step after step: run the step's moves, then show the new scene,
  then move the line highlight. Steps where nothing visible changed get a short beat.
- At the end it rests for about 2.5 seconds and starts again, until the code changes.
- Pause, previous, next, the slider and the speeds (0.5×, 1×, 2×) stay. Stepping
  by hand shows the step at once with its move played quickly.
- Reduced motion: no flights or loops; steps change in place with the narration,
  advanced by hand.

### Layout
- Desktop (900 px and wider): Visualize becomes a left-column tab next to Problem
  and Hints. The editor and results keep the right column, so code and animation
  are side by side. The current line is highlighted in the real editor, and the
  highlight clears as soon as the code is edited.
- Phone: Visualize stays a tab. It plays as soon as it is opened, and keeps the
  small read-only code strip because the editor is not on screen.

### Look
- As the demo. The font becomes Avenir Next across the whole app (it ships with
  macOS and iOS), falling back to Nunito elsewhere.

## Calls made without asking (cheap to change)
- Avenir Next is applied app-wide, not only in the visualizer.
- On desktop the animation replaces the problem text while its tab is picked.
- The live view records the selected example, starting with Example 1.
- Linked lists and trees get the new look but no flights yet.

## Left to the builder
File and function names, exact timings and easing (start from the demo's), how
elements are addressed for flights, and test layout.
