import { Tabs } from 'expo-router/js-tabs';
import type { ColorValue } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useI18n } from '@/i18n';
import { fontFamily, useColors } from '@/theme';

const icons = {
  home: 'M3.5 11 12 3.8 20.5 11v8a1.8 1.8 0 0 1-1.8 1.8H15v-6H9v6H5.3A1.8 1.8 0 0 1 3.5 19Z',
  activity: 'M8.5 6H20M8.5 12H20M8.5 18H20M4 6h.01M4 12h.01M4 18h.01',
  add: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18ZM12 8v8M8 12h8',
  insights: 'M5 20v-7M12 20V4M19 20v-11',
  profile: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20.5c.5-4 3.5-6 8-6s7.5 2 8 6',
};

const icon = (path: string) =>
  function TabIcon({ color }: { color: ColorValue }) {
    return (
      <Svg width={26} height={26} viewBox="0 0 24 24" aria-hidden>
        <Path d={path} stroke={color} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  };

/**
 * The tab bar in the browser preview. Expo's browser version of the phone's own tab bar floats over
 * the top without icons, so this one is drawn to look like the phone's.
 */
export function MainTabs() {
  const colors = useColors();
  const { t, language } = useI18n();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.inkSoft,
        tabBarLabelPosition: 'below-icon',
        tabBarLabelStyle: {
          fontFamily: fontFamily(language, 'subheading'),
          fontSize: 12,
        },
        tabBarStyle: {
          height: 72,
          paddingTop: 8,
          paddingBottom: 8,
          borderTopWidth: 1,
          borderTopColor: colors.line,
          backgroundColor: colors.surface,
        },
      }}>
      <Tabs.Screen name="index" options={{ title: t('tabHome'), tabBarIcon: icon(icons.home) }} />
      <Tabs.Screen
        name="activity"
        options={{ title: t('tabActivity'), tabBarIcon: icon(icons.activity) }}
      />
      <Tabs.Screen name="add" options={{ title: t('tabAdd'), tabBarIcon: icon(icons.add) }} />
      <Tabs.Screen
        name="insights"
        options={{ title: t('tabInsights'), tabBarIcon: icon(icons.insights) }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: t('tabProfile'), tabBarIcon: icon(icons.profile) }}
      />
    </Tabs>
  );
}
