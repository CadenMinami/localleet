import { registerSW } from 'virtual:pwa-register';
import { reloadWhenSafe } from './app/updates';
// Starts the app: loads the problem bundle, opens local storage, starts syncing
// with the Mac when it can be reached, and gets Python loading in the background.

import { render } from 'preact';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/motion.css';
import './styles/visualizer.css';
import './styles/interview.css';
import { Services, localToday } from './app/services';
import type { Bundle } from './domain/types';
import { createBrowserRunner } from './runner/client';
import { LocalStore } from './store/db';
import { SyncClient } from './store/syncClient';
import { RunNoter } from './notes/runNotes';
import { startCapture } from './interview/capture';
import { gradeInterview, interviewStatus, interviewTurn, transcribe } from './interview/interviewClient';
import { Speaker } from './interview/speaker';
import type { InterviewDeps } from './app/services';
import { App } from './ui/App';
import { HintPanel } from './ui/HintPanel';
import { Home } from './ui/Home';
import { ImportChecklist } from './ui/ImportChecklist';
import { ReviewSheet } from './ui/ReviewSheet';
import { SettingsScreen } from './ui/SettingsScreen';
import { ProblemsScreen } from './ui/ProblemsScreen';
import { InterviewHistory } from './ui/InterviewHistory';

async function start(): Promise<void> {
  const root = document.getElementById('app')!;
  let bundle: Bundle;
  try {
    bundle = await (await fetch('/bundle.json')).json();
  } catch {
    root.textContent = 'The problem set could not be loaded. Open the app once while connected to your Mac.';
    return;
  }
  const store = new LocalStore();
  const sync = new SyncClient(store);
  const runner = createBrowserRunner(bundle.judge);
  const runNoter = new RunNoter(store);
  void sync.startAutoSync();
  void runner.warmUp().catch(() => undefined);
  // One voice for the whole app, so a line from one interview can't overlap the next.
  const interview: InterviewDeps = {
    status: () => interviewStatus(),
    transcribe: (audio) => transcribe(audio),
    turn: (req) => interviewTurn(req),
    grade: (req) => gradeInterview(req),
    startCapture,
    speaker: new Speaker(window.speechSynthesis ?? null),
  };
  render(
    <Services.Provider value={{ bundle, store, sync, runner, runNoter, interview, today: () => localToday() }}>
      <App screens={{
        path: () => <Home />,
        problems: () => <ProblemsScreen />,
        review: () => <ReviewSheet />,
        settings: () => <SettingsScreen />,
        hints: (props) => <HintPanel {...props} />,
        interviews: () => <InterviewHistory />,
        import: () => <ImportChecklist onDone={() => { location.hash = '#/'; }} />,
      }} />
    </Services.Provider>,
    root,
  );
}

void start();

// Store the app for offline use. When a new build is on the Mac, it installs in the
// background and the page reloads into it, but not while a problem is open.
registerSW({ immediate: true, onNeedReload: () => reloadWhenSafe() });
