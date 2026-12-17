# Visualizer ("Watch it run")

## Intent

Caden wants to *see* what his solution is doing while he works on it, like a 3Blue1Brown animation: pointers sliding along an array, a stack growing, a hash map filling, a tree being walked. He also wants to use the picture to talk through his process, which interview mode will need later.

## What gets built

A **Visualize** tab on the solve screen. It runs Caden's own code on one example test and records every step. He can then play the run back or scrub through it:

- **Code strip:** shows his code with the current line highlighted.
- **Stage:** draws each local variable by its shape.
  - lists are a row of boxes with index labels;
  - int variables that are valid indexes into a list are drawn as labelled arrows under that list (`l`, `r`, `i`);
  - dicts and Counters are key → value chips;
  - sets are chips;
  - lists used as stacks or deques are drawn the same as lists;
  - `ListNode` chains are nodes joined by arrows, with every variable pointing at a node labelled on it;
  - `TreeNode` trees are laid out level by level, with pointer variables labelled the same way;
  - scalars (int, str, bool, None) are a name = value pill.
- **Change highlight:** anything that changed on this step pulses gold, and values that moved slide to their new place. Reduced motion turns this into an instant swap.
- **Call stack:** recursive calls show as stacked frames with their depth. The stage draws the top frame, and tapping a lower frame shows that frame instead.
- **Controls:** pick an example (Example 1, 2, …), then ⏮ ◀ ▶/⏸ ▶ ⏭, a step slider, a speed choice (0.5×, 1×, 2×), and a "Step n of N · line L" readout. The left and right arrow keys step.
- **Error case:** if his code raises an error, the last step shows the error. If it never ends, the recording stops at the step cap and shows "Stopped after 2000 steps (is there an infinite loop?)".

## Decided (Claude's call; Caden opted out of questions with "create a plan")

- **What it shows:** it animates Caden's own code as it runs (option 1). It does not show a hand-authored animation per problem, which is not possible across 150 problems, and it is not a sketchpad. This choice matches "visualize the problem *as I'm doing it*".
- **Where it runs:** offline, in the existing Pyodide worker, using `sys.settrace`. There is no server and no LLM.
- **Function problems only in v1.** Design problems (Min Stack and the like) show "Visualizing class problems is coming later."
- **Look:** a dark "chalkboard" stage in both themes, using the app palette for highlights: gold for changed, blue for pointers, green for the return value. The rest of the app stays as it is.

## Non-goals

- editing values mid-run, or breakpoints;
- tracing helper functions defined outside `Solution` (they are recorded if they live in his code, but get no special view);
- design problems;
- performance profiling.

## Constraints

- **Caps:**
  - at most 2,000 steps per recording;
  - values are snapshotted with containers capped at 64 items and nesting at 4 levels, with "…" past the cap;
  - node graphs are capped at 64 nodes and are cycle-safe;
  - one step keeps at most 1500 values across all its frames (innermost frame first); past that, lists are cut short (`more`) and values become "…";
  - the whole recording keeps at most 200,000 values (about 4 MB of JSON); past that it stops with `stopped: "size"` and shows "Stopped early: the recording got too big to play back smoothly."
- **Time limit:** recording uses the same 10 s timeout and worker reset as normal runs.
- **The judge must not change.** Normal Submit/Run behaviour and results are untouched, and tracing is a separate entry point.
- **Accessibility:**
  - reduced motion is respected;
  - controls are 44 px or larger;
  - the stage has a text description of each step for screen readers, e.g. "Line 5. l = 0, r = 4. nums[0] and nums[4] compared."
