import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { useLoaded } from './use-loaded';

let mockFocusReported = true;
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual('react').useEffect(() => (mockFocusReported ? effect() : undefined), [effect]),
}));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => 'db' }));

const load = jest.fn(async () => 'records');

function Reader() {
  const { value } = useLoaded(load);
  return <Text>{value ?? 'nothing'}</Text>;
}

test.each([
  ['focus is reported', true],
  ['focus is not reported, as after setup', false],
])('reads once when %s', async (_, reported) => {
  mockFocusReported = reported;
  load.mockClear();
  await render(<Reader />);
  expect(await screen.findByText('records')).toBeOnTheScreen();
  expect(load).toHaveBeenCalledTimes(1);
});
