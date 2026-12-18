import { apiBaseUrl, siteUrl } from './base-url';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Platform } from 'react-native';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { hostUri: '192.168.1.24:8081' } },
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));

const oldUrl = process.env.EXPO_PUBLIC_API_URL;
const oldPort = process.env.EXPO_PUBLIC_API_PORT;

afterEach(() => {
  Object.assign(Platform, { OS: 'android' });
  if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  if (oldPort === undefined) delete process.env.EXPO_PUBLIC_API_PORT;
  else process.env.EXPO_PUBLIC_API_PORT = oldPort;
});

describe('API base URL', () => {
  it('uses FastAPI port 8000 on the Expo LAN host by default', () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    delete process.env.EXPO_PUBLIC_API_PORT;
    expect(apiBaseUrl()).toBe('http://192.168.1.24:8000/api/v1');
  });

  it('allows an explicit LAN backend port', () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    process.env.EXPO_PUBLIC_API_PORT = '8100';
    expect(apiBaseUrl()).toBe('http://192.168.1.24:8100/api/v1');
  });

  it('normalizes an explicit backend URL trailing slash', () => {
    process.env.EXPO_PUBLIC_API_URL = 'https://kanakku.example/';
    expect(apiBaseUrl()).toBe('https://kanakku.example/api/v1');
    expect(siteUrl()).toBe('https://kanakku.example');
  });

  it('builds customer links on the FastAPI host for an Android phone', () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    delete process.env.EXPO_PUBLIC_API_PORT;
    expect(siteUrl()).toBe('http://192.168.1.24:8000');
  });

  it('uses the integrated LAN backend for confirmation links', () => {
    process.env.EXPO_PUBLIC_API_URL = 'http://10.6.131.62:8015';
    process.env.EXPO_PUBLIC_API_PORT = '8015';
    expect(apiBaseUrl()).toBe('http://10.6.131.62:8015/api/v1');
    expect(siteUrl() + '/c/claim/demo').toBe('http://10.6.131.62:8015/c/claim/demo');
  });

  it('builds local Expo web QR links on FastAPI rather than Metro', () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    process.env.EXPO_PUBLIC_API_PORT = '8002';
    Object.assign(Platform, { OS: 'web' });
    Object.defineProperty(window, 'location', { configurable: true, value: { protocol: 'http:', hostname: 'localhost' } });
    expect(siteUrl()).toBe('http://localhost:8002');
    expect(apiBaseUrl()).toBe('http://localhost:8002/api/v1');
  });
});
