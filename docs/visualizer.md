# Watch your code run

How the **Visualize** tab animates your own code, one step at a time.

Open a problem and go to the **Visualize** tab. Half a second after you stop typing, your code runs on the chosen example in the browser and the run plays as an animation, over and over. A duck says what each step did, like "seen[8] = 1" or "is 8 in seen? yes". Pause, step, drag the slider, or change the speed to 0.5×, 1× or 2×. The left and right arrow keys step too.

- Values fly from where they came from to where they're stored, then land with a small squash. A missed lookup shakes, a hit glows green.
- Lists are rows of tiles and dicts are trays of key and value tiles. An int named like an index (`i`, `j`, `l`, `r`, `left`, `right`, `mid` and a few more) is an arrow under the list it points into, and glides when it moves.
- On a laptop the animation sits beside the editor, and the line that's running is lit up in gold in the editor. On a phone, Visualize is its own tab with a copy of the code under the controls.
- While you're mid-edit, the last version that ran keeps playing, with a short note if the new code has an error.
- In recursive code, the call stack is listed. Tap a lower call to see its variables.
- A recording stops after 2000 steps, so an endless loop shows "Stopped after 2000 steps (is there an infinite loop?)" instead of freezing.
- Class problems such as Min Stack aren't supported yet. Their tab says "coming later".
- With reduced motion turned on, nothing flies or plays by itself. Each step just appears when you step.

Design detail: [docs/superpowers/specs/2026-12-16-visualizer-design.md](superpowers/specs/2026-12-16-visualizer-design.md) and [docs/superpowers/specs/2026-12-16-live-visualizer-design.md](superpowers/specs/2026-12-16-live-visualizer-design.md).

[Back to the README](../README.md)
