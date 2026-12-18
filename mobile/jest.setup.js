jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default
);

// Settings live in the phone's storage; tests get a fresh, empty one.
jest.mock('expo-sqlite/localStorage/install', () => {
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  });
});

require('react-native-reanimated').setUpTests();
require('react-native-gesture-handler/jestSetup');
/* global jest */
