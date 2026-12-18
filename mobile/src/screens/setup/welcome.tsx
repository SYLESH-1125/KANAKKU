import { router, useLocalSearchParams } from 'expo-router';

import { Login } from '@/screens/login';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';

import { Setup } from '.';

/**
 * What a new worker sees. Login is one of its steps: as a page of its own outside the welcome, the
 * router would choose it as the first screen of the app.
 */
export function Welcome() {
  const { step } = useLocalSearchParams<{ step?: string }>();
  if (step === 'login') return <Login />;
  if (step === 'demo' && __DEV__) return <DemoChoice />;
  return <Setup />;
}

const personas = [
  { id: 'meena', name: 'Meena', work: 'Tailoring and tuition', shows: 'Split payments and evidence' },
  { id: 'arun', name: 'Arun', work: 'Delivery rider', shows: 'Platform earnings and deductions' },
  { id: 'ramesh', name: 'Ramesh', work: 'Dairy worker', shows: 'Quantity and pending settlement' },
  { id: 'nila', name: 'Nila', work: 'Two-year multi-occupation history', shows: 'Income patterns and collection opportunities' },
  { id: 'analysis', name: 'Analysis Demo', work: 'Synthetic transaction assurance examples', shows: '12 documented checks across varied work records' },
] as const;

function DemoChoice() {
  return <StackScreen>
    <ThemedText variant="title" role="heading">Explore a demo workspace</ThemedText>
    <ThemedText>These are synthetic financial records in the local demo database. Sign in with the normal development code shown on the next screen.</ThemedText>
    {personas.map((person) => <Card key={person.id}>
      <ThemedText variant="heading">{person.name} · {person.work}</ThemedText>
      <ThemedText>{person.shows}</ThemedText>
      <Button title={`Open ${person.name}`} onPress={() => router.push({ pathname: '/welcome/[step]', params: { step: 'login', demo: person.id } })} />
    </Card>)}
    <Button variant="quiet" title="Back to welcome" onPress={() => router.replace('/welcome/hello')} />
  </StackScreen>;
}
