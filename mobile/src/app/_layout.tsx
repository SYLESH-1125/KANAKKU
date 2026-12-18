import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Manrope_600SemiBold } from '@expo-google-fonts/manrope/600SemiBold';
import { Mukta_400Regular } from '@expo-google-fonts/mukta/400Regular';
import { Mukta_600SemiBold } from '@expo-google-fonts/mukta/600SemiBold';
import { MuktaMalar_400Regular } from '@expo-google-fonts/mukta-malar/400Regular';
import { MuktaMalar_600SemiBold } from '@expo-google-fonts/mukta-malar/600SemiBold';
import { MuktaMalar_700Bold } from '@expo-google-fonts/mukta-malar/700Bold';
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins/600SemiBold';
import { Poppins_800ExtraBold } from '@expo-google-fonts/poppins/800ExtraBold';
import { useFonts } from 'expo-font';
import { router, type ErrorBoundaryProps } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { forgetSession, getAccountProfile, hasRestoredProfile, loadSession, markProfileRestored, useSession } from '@/account/session';
import { ApiError } from '@/api/client';
import { Button } from '@/components/button';
import { Intro } from '@/components/intro';
import { useIntro } from '@/components/intro-state';
import { PhoneFrame } from '@/components/phone-frame';
import { RoundButton } from '@/components/round-button';
import { StorageProblem } from '@/components/storage-problem';
import { ThemedText } from '@/components/themed-text';
import { migrate } from '@/db/schema';
import { I18nProvider, useI18n } from '@/i18n';
import { endWelcome, forgetProfile, restoreAuthenticatedProfile, useProfile } from '@/profile/profile';
import { AutoSync } from '@/sync/auto-sync';
import { fontFamily, spacing, useColors } from '@/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Poppins_800ExtraBold,
    Poppins_600SemiBold,
    Manrope_600SemiBold,
    Inter_400Regular,
    Inter_500Medium,
    Mukta_400Regular,
    Mukta_600SemiBold,
    MuktaMalar_400Regular,
    MuktaMalar_600SemiBold,
    MuktaMalar_700Bold,
  });
  // If a font fails, the phone's own font is better than a screen that never opens.
  const sessionRead = useSession(({ session }) => session !== undefined);
  const session = useSession(({ session }) => session);
  const [identityState, setIdentityState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [identityRetry, setIdentityRetry] = useState(0);
  const ready = (fontsLoaded || fontError !== null) && sessionRead && (session === null || (session !== undefined && hasRestoredProfile(session.token) && identityState !== 'error'));

  const plays = useIntro((state) => state.plays);
  useEffect(() => {
    loadSession();
  }, []);

  useEffect(() => {
    if (session === undefined) return;
    if (session === null) return;
    if (hasRestoredProfile(session.token)) return;
    let active = true;
    queueMicrotask(() => { if (active) setIdentityState('loading'); });
    void getAccountProfile(session.token).then((server) => {
      if (!active || useSession.getState().session?.token !== session.token || server.workerId !== session.workerId) return;
      const profile = restoreAuthenticatedProfile(server.profile, server.profileUpdatedAt);
      markProfileRestored(session.token);
      if (profile.name.trim() && profile.state && profile.occupations.length) endWelcome();
      setIdentityState('ready');
    }).catch(async (error) => {
      if (!active || useSession.getState().session?.token !== session.token) return;
      if (error instanceof ApiError && error.status === 401) {
        await forgetSession();
        forgetProfile();
        setIdentityState('ready');
      } else setIdentityState('error');
    });
    return () => { active = false; };
  }, [session, identityRetry]);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (identityState === 'error') return <GestureHandlerRootView style={{ flex: 1 }}><I18nProvider>
    <View style={{ flex: 1, justifyContent: 'center', padding: spacing.lg, gap: spacing.md }}>
      <ThemedText accessibilityRole="alert">Could not restore your account from KANAKKU. Check the server connection and try again.</ThemedText>
      <Button title="Retry account restore" onPress={() => setIdentityRetry((value) => value + 1)} />
    </View>
  </I18nProvider></GestureHandlerRootView>;
  if (!ready) return null;
  return (
    <GestureHandlerRootView>
      <I18nProvider>
        <StatusBar style="dark" />
        <SQLiteProvider databaseName="kanakku.db" onInit={migrate}>
          <PhoneFrame>
            <Screens />
            <Intro key={plays} />
          </PhoneFrame>
          <AutoSync />
        </SQLiteProvider>
      </I18nProvider>
    </GestureHandlerRootView>
  );
}

function Screens() {
  const colors = useColors();
  const { t, language } = useI18n();
  const welcomed = useProfile((profile) => profile.welcomed);
  const session = useSession((state) => state.session);
  const canOpenAccount = welcomed && Boolean(session);
  const entryTitle = ({ route }: { route: { params?: object } }) => {
    const { direction } = (route.params ?? {}) as { direction?: string };
    return { title: t(direction === 'OUT' ? 'moneyOut' : 'moneyIn') };
  };
  return (
    <Stack
      screenOptions={() => ({
        headerStyle: { backgroundColor: colors.sky },
        headerShadowVisible: false,
        headerTintColor: colors.brand,
        headerTitleStyle: {
          fontFamily: fontFamily(language, 'heading'),
          color: colors.ink,
        },
        headerTitleAlign: 'center',
        headerBackVisible: false,
        headerLeft: () => (
          // The phone adds its own space at the edge. The browser preview does not.
          <View style={Platform.OS === 'web' && { marginLeft: spacing.md }}>
            <RoundButton
              mark="back"
              label={t('goBack')}
              // A deep link may have no back history; use the active onboarding/Home entry.
              onPress={() => (router.canGoBack()
                ? router.back()
                : router.replace(canOpenAccount ? '/' : '/welcome/hello'))}
            />
          </View>
        ),
      })}>
      {/* A new worker sees only the welcome. Finishing it swaps in the rest of the app. */}
      <Stack.Protected guard={!canOpenAccount} redirectTo="(tabs)">
        <Stack.Screen
          name="welcome/[step]"
          options={({ route }) => {
            // The first screen is one full picture, so it has no bar across the top.
            const step = (route.params as { step?: string } | undefined)?.step;
            return { title: '', headerShown: step !== undefined && step !== 'hello' };
          }}
        />
      </Stack.Protected>
      <Stack.Protected
        guard={canOpenAccount}
        redirectTo={{ name: 'welcome/[step]', params: { step: 'hello' } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="add" options={{ headerShown: false, presentation: 'transparentModal' }} />
        <Stack.Screen name="activity" options={{ title: 'Previous device records' }} />
        <Stack.Screen name="profile" options={{ title: 'Profile' }} />
        <Stack.Screen name="stage1" options={{ title: t('stage1Title') }} />
        <Stack.Screen name="work/[id]" options={{ title: 'Work details' }} />
        <Stack.Screen name="financial/[id]" options={{ title: 'Money details' }} />
        <Stack.Screen name="stage1-import" options={{ title: 'Import history' }} />
        <Stack.Screen name="stage2" options={{ title: 'Income Inbox' }} />
        <Stack.Screen name="stage2-graph" options={{ title: 'TrustGraph' }} />
        <Stack.Screen name="stage1-other" options={{ title: 'Expenses and transfers' }} />
        <Stack.Screen name="add/cash" options={entryTitle} />
        <Stack.Screen name="add/steps/[step]" options={entryTitle} />
        <Stack.Screen name="add/receipt" options={{ title: t('receiptTitle') }} />
        <Stack.Screen name="transaction/[id]" options={{ title: t('record') }} />
        <Stack.Screen name="transaction/[id]/saved" options={{ title: '' }} />
        <Stack.Screen name="transaction/[id]/receipt" options={{ title: t('receipt') }} />
        <Stack.Screen name="transaction/[id]/evidence" options={{ title: t('evidenceTitle') }} />
        <Stack.Screen name="transaction/[id]/acknowledge" options={{ title: t('customerCheck') }} />
        <Stack.Screen name="transaction/[id]/correct" options={{ title: t('correct') }} />
        <Stack.Screen name="setup/[step]" options={{ title: t('setupTitle') }} />
        <Stack.Screen name="channels" options={{ title: t('channels') }} />
        <Stack.Screen name="proof" options={{ title: t('proofTitle') }} />
        <Stack.Screen name="score" options={{ title: t('tileReady') }} />
        <Stack.Screen name="forecast" options={{ title: t('tileFlow') }} />
        <Stack.Screen name="checks" options={{ title: t('tileCheck') }} />
        <Stack.Screen name="alerts" options={{ title: t('alertsTitle') }} />
        <Stack.Screen name="dues" options={{ title: t('duesTitle') }} />
        <Stack.Screen name="dues/add" options={{ title: t('duesTitle') }} />
        <Stack.Screen name="tax" options={{ title: t('tileTax') }} />
        <Stack.Screen name="ask" options={{ title: t('askTitle') }} />
        <Stack.Screen name="add/message" options={{ title: t('messageTitle') }} />
        <Stack.Screen name="passport" options={{ title: t('passportTitle') }} />
        <Stack.Screen name="schemes" options={{ title: t('schemesTitle') }} />
        <Stack.Screen name="look" options={{ title: t('youAre') }} />
        <Stack.Screen name="family" options={{ title: t('familyTitle') }} />
        <Stack.Screen name="whatsapp" options={{ title: t('whatsappTitle') }} />
        <Stack.Screen name="account" options={{ title: t('accountTitle') }} />
        <Stack.Screen name="login" options={{ title: '' }} />
      </Stack.Protected>
    </Stack>
  );
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <I18nProvider>
      <StorageProblem retry={retry} />
    </I18nProvider>
  );
}
