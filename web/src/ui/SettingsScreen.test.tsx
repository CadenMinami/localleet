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
