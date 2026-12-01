import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, useRef } from 'react';
import { Linking, View, Text, Animated, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useWishlistStore } from '@/store/wishlist';

const parseHashParams = (url: string): Record<string, string> => {
  const hash = url.split('#')[1] || '';
  return Object.fromEntries(hash.split('&').filter(Boolean).map(p => {
    const [k, v] = p.split('=');
    return [k, decodeURIComponent(v || '')];
  }));
};

export default function RootLayout() {
  const loadWishlist = useWishlistStore(s => s.loadFromSupabase);
  const clearWishlist = useWishlistStore(s => s.clear);
  const [showSplash, setShowSplash] = useState(true);
  const splashOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const timer = setTimeout(() => {
      Animated.timing(splashOpacity, { toValue: 0, duration: 500, useNativeDriver: true }).start(() => setShowSplash(false));
    }, 2000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    loadWishlist();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') loadWishlist();
      if (event === 'SIGNED_OUT') clearWishlist();
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const handleUrl = async (url: string) => {
      if (!url.includes('type=recovery') && !url.includes('access_token')) return;
      const params = parseHashParams(url);
      if (params.access_token) {
        await supabase.auth.setSession({
          access_token: params.access_token,
          refresh_token: params.refresh_token || '',
        });
        router.replace('/(auth)/reset-password');
      }
    };

    Linking.getInitialURL().then(url => { if (url) handleUrl(url); });
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => sub.remove();
  }, []);

  return (
    <>
      <StatusBar style={showSplash ? 'light' : 'auto'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="store/[slug]" options={{ headerShown: false }} />
        <Stack.Screen name="product/[id]" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="cart" options={{ headerShown: true, title: 'My Cart', presentation: 'modal' }} />
        <Stack.Screen name="order/[id]" options={{ headerShown: true, title: 'Order Details' }} />
      </Stack>
      {showSplash && (
        <Animated.View style={[splash.container, { opacity: splashOpacity }]} pointerEvents="none">
          <View style={splash.content}>
            <Text style={splash.logo}>🛒</Text>
            <Text style={splash.appName}>D Market</Text>
            <Text style={splash.tagline}>Fresh. Fast. Local.</Text>
          </View>
          <View style={splash.footer}>
            <Text style={splash.poweredBy}>Powered by</Text>
            <Text style={splash.freddy}>Freddy Habib</Text>
            <Text style={splash.phone}>📞 71 925 840</Text>
          </View>
        </Animated.View>
      )}
    </>
  );
}

const splash = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#16A34A',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
  },
  content: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 8 },
  logo: { fontSize: 72, marginBottom: 8 },
  appName: { fontSize: 48, fontWeight: '900', color: '#fff', letterSpacing: -2 },
  tagline: { fontSize: 16, color: 'rgba(255,255,255,0.75)', fontWeight: '500', letterSpacing: 0.5 },
  footer: { paddingBottom: 48, alignItems: 'center', gap: 2 },
  poweredBy: { fontSize: 12, color: 'rgba(255,255,255,0.6)', fontWeight: '500' },
  freddy: { fontSize: 18, color: '#fff', fontWeight: '800', letterSpacing: 0.5 },
  phone: { fontSize: 14, color: 'rgba(255,255,255,0.85)', fontWeight: '600', letterSpacing: 1 },
});
// Build 20261202
