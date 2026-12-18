import { fireEvent, screen, waitFor } from '@testing-library/preact';
import { SettingsScreen } from './SettingsScreen';
import { renderWith } from '../test/renderWith';

test('changing the daily goal is saved', async () => {
  const { store } = renderWith(<SettingsScreen fetchFn={async () => new Response(JSON.stringify({ model: 'm1' }))} />);
  fireEvent.change(await screen.findByLabelText('Daily goal'), { target: { value: '3' } });
  await waitFor(async () => expect(await store.getKv('settings')).toMatchObject({ dailyGoal: 3 }));
});

test('shows the hint model, or that the Mac is unreachable', async () => {
  renderWith(<SettingsScreen fetchFn={async () => new Response(JSON.stringify({ model: 'gemma4:26b' }))} />);
  expect(await screen.findByText('gemma4:26b')).toBeTruthy();
});

test('unreachable Mac is reported plainly', async () => {
  renderWith(<SettingsScreen fetchFn={async () => { throw new TypeError('offline'); }} />);
  expect(await screen.findByText(/Can’t reach your Mac/)).toBeTruthy();
});

test('the interview settings are saved', async () => {
  const { store } = renderWith(<SettingsScreen fetchFn={async () => new Response(JSON.stringify({ model: 'm1' }))} />);
  fireEvent.change(await screen.findByLabelText('Interview length'), { target: { value: '45' } });
  await waitFor(async () => expect(await store.getKv('settings')).toMatchObject({ interviewMinutes: 45 }));
  const voice = screen.getByRole('checkbox', { name: 'Interviewer speaks out loud' }) as HTMLInputElement;
  expect(voice.checked).toBe(true);
  fireEvent.click(voice);
  await waitFor(async () => expect(await store.getKv('settings')).toMatchObject({ interviewMinutes: 45, interviewVoice: false }));
  const run = screen.getByRole('checkbox', { name: 'Allow running code during interviews' }) as HTMLInputElement;
  expect(run.checked).toBe(false);
  fireEvent.click(run);
  await waitFor(async () => expect(await store.getKv('settings')).toMatchObject({ interviewVoice: false, interviewRun: true }));
});
