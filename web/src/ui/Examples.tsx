// The worked examples under a problem's statement: "Example 1", then its Input and
// Output in the code font. Shows nothing when the problem has no example tests.

import { examplesFor } from '../domain/examples';
import type { Problem } from '../domain/types';

/** Text with a line-break chance after every comma, so long lists wrap between
 *  values instead of in the middle of one. Copying the text is unchanged. */
function wrapAtCommas(text: string) {
  return text.split(',').flatMap((part, i) => (i === 0 ? [part] : [',', <wbr />, part]));
}

export function Examples({ problem }: { problem: Problem }) {
  const examples = examplesFor(problem);
  if (examples.length === 0) return null;
  return (
    <div class="examples">
      {examples.map((ex, i) => (
        <div class="example">
          <h2>Example {i + 1}</h2>
          <pre class="example-io">
            <strong>Input:</strong> {wrapAtCommas(ex.input)}{'\n'}<strong>Output:</strong> {wrapAtCommas(ex.output)}
          </pre>
        </div>
      ))}
    </div>
  );
}
