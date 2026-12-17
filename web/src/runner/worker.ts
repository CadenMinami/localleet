// Background worker that owns Python. Running user code here means an infinite loop
// only freezes this worker, which the page can throw away, never the page itself.

import { loadPyodide, type PyodideAPI } from 'pyodide';
import { installJudge, runInPyodide, traceInPyodide } from './pyodideCore';

let python: Promise<PyodideAPI> | null = null;

self.onmessage = async (event: MessageEvent) => {
  const msg = event.data;
  if (msg.type === 'init') {
    python = loadPyodide({ indexURL: msg.indexURL }).then((py) => {
      installJudge(py, msg.judge);
      return py;
    });
    try {
      await python;
      self.postMessage({ type: 'ready' });
    } catch (err) {
      self.postMessage({ type: 'failed', error: String(err) });
    }
  } else if (msg.type === 'run' && python) {
    const py = await python;
    try {
      self.postMessage({ type: 'result', id: msg.id, results: runInPyodide(py, msg.code, msg.problem, msg.which) });
    } catch (err) {
      self.postMessage({ type: 'result', id: msg.id, results: [], error: String(err) });
    }
  } else if (msg.type === 'trace' && python) {
    const py = await python;
    try {
      self.postMessage({ type: 'traced', id: msg.id, result: traceInPyodide(py, msg.code, msg.problem, msg.index) });
    } catch (err) {
      // Python itself died (not the user's code failing): the page replaces this worker.
      self.postMessage({ type: 'traced', id: msg.id, crashed: String(err) });
    }
  }
};
