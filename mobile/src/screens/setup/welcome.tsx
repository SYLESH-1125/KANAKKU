import { router, useLocalSearchParams } from 'expo-router';

import { Login } from '@/screens/login';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { DemoPersonaPortrait } from '@/demo/persona-portrait';
import { demoPersonas } from '@/demo/personas';
import { View } from 'react-native';
import { makeStyles, spacing } from '@/theme';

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

function DemoChoice() {
  const styles = useStyles();
  return <StackScreen>
    <ThemedText variant="title" role="heading">Explore a demo workspace</ThemedText>
    <ThemedText>These are synthetic financial records in the local demo database. Sign in with the normal development code shown on the next screen.</ThemedText>
    {demoPersonas.map((person) => <Card key={person.id}>
      <View style={styles.person}>
        <DemoPersonaPortrait persona={person} />
        <View style={styles.copy}>
          <ThemedText variant="heading">{person.name}</ThemedText>
          <ThemedText>{person.work}</ThemedText>
        </View>
      </View>
      <ThemedText variant="small">{person.shows}</ThemedText>
      <Button title={`Open ${person.name}`} onPress={() => router.push({ pathname: '/welcome/[step]', params: { step: 'login', demo: person.id } })} />
    </Card>)}
    <Button variant="quiet" title="Back to welcome" onPress={() => router.replace('/welcome/hello')} />
  </StackScreen>;
}

const useStyles = makeStyles(() => ({
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  copy: { flex: 1, minWidth: 0 },
}));
