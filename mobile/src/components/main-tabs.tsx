import { NativeTabs } from 'expo-router/native-tabs';

import { useI18n } from '@/i18n';
import { fontFamily, useColors } from '@/theme';

/** The phone's own tab bar. */
export function MainTabs() {
  const colors = useColors();
  const { t, language } = useI18n();
  const label = {
    fontFamily: fontFamily(language, 'subheading'),
    fontSize: 12,
  };
  return (
    <NativeTabs
      backgroundColor={colors.surface}
      indicatorColor={colors.brandSoft}
      iconColor={{ default: colors.inkSoft, selected: colors.brand }}
      labelVisibilityMode="labeled"
      labelStyle={{
        default: { ...label, color: colors.ink },
        // Named here because the browser falls back to white, which cannot be read on the indicator.
        selected: { ...label, color: colors.brand },
      }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
        <NativeTabs.Trigger.Label>{t('tabHome')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="activity">
        <NativeTabs.Trigger.Icon sf="list.bullet" md="format_list_bulleted" />
        <NativeTabs.Trigger.Label>{t('tabActivity')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="add">
        <NativeTabs.Trigger.Icon sf="plus.circle.fill" md="add_circle" />
        <NativeTabs.Trigger.Label>{t('tabAdd')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="insights">
        <NativeTabs.Trigger.Icon sf="chart.bar.fill" md="bar_chart" />
        <NativeTabs.Trigger.Label>{t('tabInsights')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Icon sf="person.fill" md="person" />
        <NativeTabs.Trigger.Label>{t('tabProfile')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
