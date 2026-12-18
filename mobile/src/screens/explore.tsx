import { router } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { spacing } from '@/theme';

export function ExploreScreen() {
  return <Screen title="Explore" subtitle="Information and records you control">
    <View style={{ gap: spacing.md }}>
      <Card><ThemedText variant="heading">Government schemes</ThemedText>
        <ThemedText>Browse existing informational scheme guides. A suggestion does not mean you qualify.</ThemedText>
        <Button title="Browse schemes" onPress={() => router.push('/schemes')} /></Card>
      <Card><ThemedText variant="heading">Your Passport preview</ThemedText>
        <ThemedText>The current shareable PDF uses selected records on this phone. The separate reconciled summary is not included in that PDF.</ThemedText>
        <Button variant="secondary" title="Open Passport" onPress={() => router.push('/passport')} /></Card>
    </View>
  </Screen>;
}
