import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { useSession } from '@/account/session';

import { I18nProvider, useI18n } from './index';

function Probe() {
  const { language, setLanguage } = useI18n();
  return <Pressable onPress={() => setLanguage('ta')}><Text>{language}</Text></Pressable>;
}

test('application language preference stays with the authenticated worker', async () => {
  localStorage.setItem('kanakku.language', 'en');
  await act(async () => useSession.setState({ session: { workerId: 'meena', token: 'meena-token', phone: '+919000000001' } }));
  const view = await render(<I18nProvider><Probe /></I18nProvider>);
  await act(async () => { await Promise.resolve(); fireEvent.press(view.getByText('en')); });
  await waitFor(() => expect(view.getByText('ta')).toBeTruthy());
  await act(async () => useSession.setState({ session: { workerId: 'arun', token: 'arun-token', phone: '+919000000002' } }));
  await waitFor(() => expect(view.getByText('en')).toBeTruthy());
  await act(async () => useSession.setState({ session: { workerId: 'meena', token: 'meena-token-2', phone: '+919000000001' } }));
  await waitFor(() => expect(view.getByText('ta')).toBeTruthy());
  await view.unmount();
  await act(async () => useSession.setState({ session: null }));
});
