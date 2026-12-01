import { Tabs } from 'expo-router';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Platform } from 'react-native';
import { useRef, useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCartStore } from '@/store/cart';
import { useWishlistStore } from '@/store/wishlist';

type TabCfg = {
  label: string;
  icon: string;
  iconOn: string;
  isCart?: boolean;
  accent?: string;
};

const CFG: Record<string, TabCfg> = {
  index:   { label: 'Home',    icon: 'home-outline',    iconOn: 'home',    },
  wishlist:{ label: 'Wishlist',icon: 'heart-outline',   iconOn: 'heart',   accent: '#EF4444' },
  cart:    { label: 'Cart',    icon: 'cart-outline',    iconOn: 'cart',    isCart: true },
  loyalty: { label: 'Loyalty', icon: 'star-outline',    iconOn: 'star',    accent: '#F59E0B' },
  profile: { label: 'Account', icon: 'person-outline',  iconOn: 'person',  },
};

function TabItem({
  routeName, isFocused, onPress, cartCount, wishlistCount,
}: {
  routeName: string; isFocused: boolean; onPress: () => void;
  cartCount: number; wishlistCount: number;
}) {
  const cfg = CFG[routeName];
  if (!cfg) return null;

  const scale  = useRef(new Animated.Value(1)).current;
  const ty     = useRef(new Animated.Value(0)).current;
  const dotOp  = useRef(new Animated.Value(isFocused ? 1 : 0)).current;

  useEffect(() => {
    if (isFocused) {
      Animated.sequence([
        Animated.spring(scale, { toValue: 1.35, useNativeDriver: true, tension: 400, friction: 5 }),
        Animated.spring(scale, { toValue: 1.1,  useNativeDriver: true, tension: 300, friction: 8 }),
      ]).start();
      Animated.spring(ty, { toValue: -4, useNativeDriver: true, tension: 300, friction: 8 }).start();
    } else {
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, tension: 300, friction: 8 }).start();
      Animated.spring(ty,    { toValue: 0, useNativeDriver: true, tension: 300, friction: 8 }).start();
    }
    Animated.timing(dotOp, { toValue: isFocused ? 1 : 0, duration: 180, useNativeDriver: true }).start();
  }, [isFocused]);

  const accent = cfg.accent ?? '#16A34A';
  const color  = isFocused ? accent : '#9CA3AF';
  const badge  = routeName === 'cart' ? cartCount : routeName === 'wishlist' ? wishlistCount : 0;

  if (cfg.isCart) {
    return (
      <TouchableOpacity onPress={onPress} style={styles.cartWrapper} activeOpacity={0.88}>
        <Animated.View style={[styles.cartCircle, { transform: [{ scale }] }]}>
          <Ionicons name="cart" size={28} color="#fff" />
          {cartCount > 0 && (
            <View style={styles.cartBadge}>
              <Text style={styles.cartBadgeTxt}>{cartCount > 9 ? '9+' : cartCount}</Text>
            </View>
          )}
        </Animated.View>
        <Text style={styles.cartLabel}>Cart</Text>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity onPress={onPress} style={styles.tabItem} activeOpacity={0.7}>
      <Animated.View style={{ transform: [{ scale }, { translateY: ty }] }}>
        <View>
          <Ionicons name={(isFocused ? cfg.iconOn : cfg.icon) as any} size={23} color={color} />
          {badge > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
            </View>
          )}
        </View>
      </Animated.View>
      <Animated.View style={[styles.dot, { backgroundColor: accent, opacity: dotOp }]} />
      <Text style={[styles.tabLabel, { color }]}>{cfg.label}</Text>
    </TouchableOpacity>
  );
}

function CustomTabBar({ state, navigation }: any) {
  const insets        = useSafeAreaInsets();
  const cartCount     = useCartStore(s => s.itemCount());
  const wishlistCount = useWishlistStore(s => s.items.length);

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {state.routes.map((route: any, i: number) => {
        const isFocused = state.index === i;
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!isFocused && !event.defaultPrevented) navigation.navigate(route.name);
        };
        return (
          <TabItem
            key={route.key}
            routeName={route.name}
            isFocused={isFocused}
            onPress={onPress}
            cartCount={cartCount}
            wishlistCount={wishlistCount}
          />
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="index"    options={{ title: 'Home'    }} />
      <Tabs.Screen name="wishlist" options={{ title: 'Wishlist' }} />
      <Tabs.Screen name="cart"     options={{ title: 'Cart'    }} />
      <Tabs.Screen name="loyalty"  options={{ title: 'Loyalty' }} />
      <Tabs.Screen name="orders"        options={{ href: null }} />
      <Tabs.Screen name="checkout"      options={{ href: null }} />
      <Tabs.Screen name="store/[slug]"  options={{ href: null }} />
      <Tabs.Screen name="profile"  options={{ title: 'Account' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    paddingTop: 10,
    paddingHorizontal: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.07,
    shadowRadius: 18,
    elevation: 24,
    borderTopWidth: Platform.OS === 'android' ? 0 : 1,
    borderTopColor: '#F3F4F6',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 2,
    gap: 1,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
    letterSpacing: 0.2,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 2,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: '#EF4444',
    borderRadius: 9,
    minWidth: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '800',
  },
  cartWrapper: {
    flex: 1,
    alignItems: 'center',
    marginTop: -20,
    paddingBottom: 2,
  },
  cartCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#16A34A',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#16A34A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 10,
    borderWidth: 3,
    borderColor: '#fff',
  },
  cartLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#16A34A',
    marginTop: 4,
  },
  cartBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#EF4444',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
    borderWidth: 2,
    borderColor: '#fff',
  },
  cartBadgeTxt: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '800',
  },
});
