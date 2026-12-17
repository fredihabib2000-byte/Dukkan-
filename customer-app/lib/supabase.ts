import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';

// TODO: SecureStore warns above ~2KB per value and a Supabase session can grow
// past that (large user_metadata). If sign-ins start failing to persist, store
// the session encrypted in AsyncStorage with only the key in SecureStore.
const ExpoSecureStoreAdapter = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

export const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
  {
    auth: {
      storage: ExpoSecureStoreAdapter,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      // PKCE: reset/magic links carry a one-time ?code= that only this device
      // (which holds the code verifier) can exchange for a session.
      flowType: 'pkce',
    },
  }
);
