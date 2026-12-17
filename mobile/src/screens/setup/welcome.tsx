import { useLocalSearchParams } from 'expo-router';

import { Login } from '@/screens/login';

import { Setup } from '.';

/**
 * What a new worker sees. Login is one of its steps: as a page of its own outside the welcome, the
 * router would choose it as the first screen of the app.
 */
export function Welcome() {
  const { step } = useLocalSearchParams<{ step?: string }>();
  return step === 'login' ? <Login /> : <Setup />;
}
