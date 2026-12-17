import { StyleSheet } from 'react-native';

import { Character } from '@/components/character';
import { StackScreen } from '@/components/screen';

import { PersonChoice } from './person-choice';

/** Corrects the answer given at sign-up. The colour and the officer follow it. */
export function LookScreen() {
  return (
    <StackScreen>
      <Character pose="hello" height={260} width={180} style={styles.middle} />
      <PersonChoice />
    </StackScreen>
  );
}

const styles = StyleSheet.create({ middle: { alignSelf: 'center' } });
