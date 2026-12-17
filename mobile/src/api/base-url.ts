import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** The address customers open links at. It is the API's address without its path. */
export const siteUrl = () =>
  Platform.OS === 'web' ? window.location.origin : apiBaseUrl().replace(/\/api\/v1$/, '');

/**
 * In development the phone reaches the API through the same address it loaded the app from.
 * A released app uses EXPO_PUBLIC_API_URL.
 */
export function apiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return `${configured}/api/v1`;
  if (Platform.OS === 'web') return '/api/v1';
  const host = Constants.expoConfig?.hostUri?.split('/')[0];
  if (!host) throw new Error('EXPO_PUBLIC_API_URL is not set');
  return `http://${host}/api/v1`;
}
