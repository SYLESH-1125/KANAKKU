import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** The address customers open links at. It is the API's address without its path. */
export const siteUrl = () => {
  if (process.env.EXPO_PUBLIC_API_URL) return apiBaseUrl().replace(/\/api\/v1$/, '');
  if (Platform.OS === 'web') {
    const port = process.env.EXPO_PUBLIC_API_PORT ?? '8000';
    return `${window.location.protocol}//${window.location.hostname}:${port}`;
  }
  return apiBaseUrl().replace(/\/api\/v1$/, '');
};

/**
 * In development, use the Expo LAN hostname with the FastAPI port.
 * A released app can set EXPO_PUBLIC_API_URL.
 */
export function apiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return `${configured.replace(/\/+$/, '')}/api/v1`;
  if (Platform.OS === 'web') {
    // Metro does not proxy API requests. Use the browser host with the configured backend port.
    const port = process.env.EXPO_PUBLIC_API_PORT ?? '8000';
    return `${window.location.protocol}//${window.location.hostname}:${port}/api/v1`;
  }
  const host = Constants.expoConfig?.hostUri?.split('/')[0];
  if (!host) throw new Error('EXPO_PUBLIC_API_URL is not set');
  // Expo hostUri carries Metro's port (typically 8081); FastAPI listens on 8000.
  // Preserve the LAN host while targeting the backend, with a port override for local setups.
  const hostname = host.replace(/:\d+$/, '');
  const port = process.env.EXPO_PUBLIC_API_PORT ?? '8000';
  return `http://${hostname}:${port}/api/v1`;
}
