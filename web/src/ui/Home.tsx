// The path, except on the very first launch, when the "already done" checklist comes first.

import { settingsFrom, useAttempts, useKv } from '../app/hooks';
import { ImportChecklist } from './ImportChecklist';
import { PathScreen } from './PathScreen';

export function Home() {
  const attempts = useAttempts();
  const kv = useKv();
  if (!attempts || !kv) return <div class="screen"><p class="muted">Loading…</p></div>;
  if (attempts.length === 0 && !settingsFrom(kv).importDone) return <ImportChecklist onDone={() => { location.hash = '#/'; }} />;
  return <PathScreen />;
}
