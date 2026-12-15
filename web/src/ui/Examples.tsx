// The worked examples under a problem's statement: "Example 1", then its Input and
// Output in the code font. Shows nothing when the problem has no example tests.

import { examplesFor } from '../domain/examples';
import type { Problem } from '../domain/types';

export function Examples({ problem }: { problem: Problem }) {
  const examples = examplesFor(problem);
  if (examples.length === 0) return null;
  return (
    <div class="examples">
      {examples.map((ex, i) => (
        <div class="example">
          <h2>Example {i + 1}</h2>
          <pre class="example-io">
            <strong>Input:</strong> {ex.input}{'\n'}<strong>Output:</strong> {ex.output}
          </pre>
        </div>
      ))}
    </div>
  );
}
