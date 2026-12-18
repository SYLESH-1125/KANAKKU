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
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { loadSession, useSession } from '@/account/session';
import { Intro } from '@/components/intro';
import { useIntro } from '@/components/intro-state';
import { PhoneFrame } from '@/components/phone-frame';
import { RoundButton } from '@/components/round-button';
import { StorageProblem } from '@/components/storage-problem';
import { migrate } from '@/db/schema';
import { I18nProvider, useI18n } from '@/i18n';
import { useProfile } from '@/profile/profile';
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
  const ready = (fontsLoaded || fontError !== null) && sessionRead;

  const plays = useIntro((state) => state.plays);
  useEffect(() => {
    loadSession();
  }, []);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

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
  const entryTitle = ({ route }: { route: { params?: object } }) => {
    const { direction } = (route.params ?? {}) as { direction?: string };
    return { title: t(direction === 'OUT' ? 'moneyOut' : 'moneyIn') };
  };
  return (
    <Stack
      screenOptions={({ navigation }) => ({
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
              // A screen opened by a link has nothing behind it, so it leads to Home.
              onPress={() => (navigation.canGoBack() ? navigation.goBack() : router.replace('/'))}
            />
          </View>
        ),
      })}>
      {/* A new worker sees only the welcome. Finishing it swaps in the rest of the app. */}
      <Stack.Protected guard={!welcomed} redirectTo="/(tabs)">
        <Stack.Screen
          name="welcome/[step]"
          options={({ route }) => {
            // The first screen is one full picture, so it has no bar across the top.
            const step = (route.params as { step?: string } | undefined)?.step;
            return { title: '', headerShown: step !== undefined && step !== 'hello' };
          }}
        />
      </Stack.Protected>
      <Stack.Protected guard={welcomed} redirectTo="/welcome/hello">
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="stage1" options={{ title: t('stage1Title') }} />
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
        <Stack.Screen name="digilocker/index" options={{ title: 'e-Shram Verification' }} />
        <Stack.Screen name="digilocker/mock" options={{ title: 'Simulated DigiLocker' }} />
        <Stack.Screen name="digilocker/callback" options={{ title: 'Verification Result' }} />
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
