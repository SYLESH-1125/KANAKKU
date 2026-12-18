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
        <ThemedText>Find programs that may fit your work and check official requirements.</ThemedText>
        <Button title="Browse opportunities" onPress={() => router.push('/opportunities')} /></Card>
      <Card><ThemedText variant="heading">My financial passport</ThemedText>
        <ThemedText>Preview your financial history, choose what to share, and control reviewer access.</ThemedText>
        <Button title="Prepare passport" onPress={() => router.push('/passport')} /></Card>
      <Card><ThemedText variant="heading">Sharing and access history</ThemedText>
        <ThemedText>See active access, reviewer questions and your responses.</ThemedText>
        <Button variant="secondary" title="Manage access" onPress={() => router.push('/passport')} /></Card>
      <Card><ThemedText variant="heading">Loan and credit preparation</ThemedText>
        <ThemedText>Explore a repayment scenario using your recorded cash flow.</ThemedText>
        <Button variant="secondary" title="Plan a loan" onPress={() => router.push('/financial-planning')} /></Card>
      <Card><ThemedText variant="heading">Savings and protection</ThemedText>
        <ThemedText>Plan savings and browse insurance or pension information.</ThemedText>
        <Button variant="secondary" title="Plan savings" onPress={() => router.push('/financial-planning')} /></Card>
    </View>
  </Screen>;
}
