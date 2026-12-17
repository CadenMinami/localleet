// The part of running code that talks to Pyodide directly. The browser worker uses
// it, and tests use it in Node with the real Pyodide, so both run the same path.

import type { PyodideAPI } from 'pyodide';
import type { Problem, TestResult } from '../domain/types';
import type { TraceResult } from '../domain/trace';

const JUDGE_DIR = '/home/pyodide/judge';

/** Put the judge's Python files into Pyodide's in-memory file system and get it ready to call. */
export function installJudge(py: PyodideAPI, files: Record<string, string>): void {
  py.FS.mkdirTree(JUDGE_DIR);
  py.FS.writeFile(`${JUDGE_DIR}/__init__.py`, '');
  for (const [name, text] of Object.entries(files)) py.FS.writeFile(`${JUDGE_DIR}/${name}`, text);
  py.runPython(`
import json, sys
if '/home/pyodide' not in sys.path:
    sys.path.insert(0, '/home/pyodide')
from judge.harness import run_tests
from judge.trace import trace_example

def _leetlocal_run(code, problem_json, which):
    return json.dumps(run_tests(code, json.loads(problem_json), which))

def _leetlocal_trace(code, problem_json, index):
    return json.dumps(trace_example(code, json.loads(problem_json), index), separators=(",", ":"))
`);
}

/** Run user code against a problem's tests. JSON in and out keeps the Python/JS boundary simple. */
export function runInPyodide(py: PyodideAPI, code: string, problem: Problem, which: 'examples' | 'all'): TestResult[] {
  const run = py.globals.get('_leetlocal_run');
  try {
    return JSON.parse(run(code, JSON.stringify(problem), which)) as TestResult[];
  } finally {
    run.destroy();
  }
}

/** Record user code running on one example, step by step, for the Visualize tab. */
export function traceInPyodide(py: PyodideAPI, code: string, problem: Problem, index: number): TraceResult {
  const trace = py.globals.get('_leetlocal_trace');
  try {
    return JSON.parse(trace(code, JSON.stringify(problem), index)) as TraceResult;
  } finally {
    trace.destroy();
  }
}
