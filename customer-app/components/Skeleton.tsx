import { useEffect, useRef } from 'react';
import { Animated, View, StyleSheet, ViewStyle } from 'react-native';

export function SkeletonBox({ width, height, radius = 8, style }: {
  width?: number | string;
  height: number;
  radius?: number;
  style?: ViewStyle;
}) {
  const anim = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  return (
    <Animated.View
      style={[
        { width: width ?? '100%', height, borderRadius: radius, backgroundColor: '#E5E7EB', opacity: anim },
        style,
      ]}
    />
  );
}

// Store card skeleton (home screen)
export function StoreCardSkeleton() {
  return (
    <View style={s.storeCard}>
      <SkeletonBox height={130} radius={12} style={{ marginBottom: 10 }} />
      <SkeletonBox width="60%" height={16} radius={6} style={{ marginBottom: 6 }} />
      <SkeletonBox width="40%" height={12} radius={6} />
    </View>
  );
}

// Product card skeleton (store screen, 2-column grid)
export function ProductCardSkeleton() {
  return (
    <View style={s.productCard}>
      <SkeletonBox height={110} radius={10} style={{ marginBottom: 8 }} />
      <SkeletonBox width="50%" height={14} radius={5} style={{ marginBottom: 5 }} />
      <SkeletonBox width="70%" height={12} radius={5} style={{ marginBottom: 5 }} />
      <SkeletonBox width="40%" height={12} radius={5} />
    </View>
  );
}

// Order card skeleton
export function OrderCardSkeleton() {
  return (
    <View style={s.orderCard}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
        <View style={{ flex: 1, gap: 6 }}>
          <SkeletonBox width="45%" height={16} radius={6} />
          <SkeletonBox width="65%" height={12} radius={5} />
        </View>
        <SkeletonBox width={72} height={28} radius={8} />
      </View>
      <View style={s.divider} />
      <SkeletonBox width="30%" height={20} radius={6} />
    </View>
  );
}

// Product detail skeleton (full screen)
export function ProductDetailSkeleton() {
  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <SkeletonBox height={360} radius={0} />
      <View style={{ padding: 20, gap: 12 }}>
        <SkeletonBox width="70%" height={24} radius={8} />
        <SkeletonBox width="30%" height={14} radius={6} />
        <SkeletonBox width="40%" height={28} radius={8} />
        <SkeletonBox height={14} radius={6} />
        <SkeletonBox height={14} radius={6} />
        <SkeletonBox width="80%" height={14} radius={6} />
      </View>
    </View>
  );
}

// Wishlist item skeleton
export function WishlistItemSkeleton() {
  return (
    <View style={s.wishCard}>
      <SkeletonBox width={90} height={90} radius={0} />
      <View style={{ flex: 1, padding: 12, gap: 8 }}>
        <SkeletonBox width="80%" height={14} radius={5} />
        <SkeletonBox width="40%" height={12} radius={5} />
        <SkeletonBox width="30%" height={18} radius={6} />
      </View>
      <View style={{ flexDirection: 'column', gap: 8, paddingRight: 12 }}>
        <SkeletonBox width={36} height={36} radius={18} />
        <SkeletonBox width={36} height={36} radius={18} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  storeCard: {
    backgroundColor: '#fff', borderRadius: 16, padding: 12, marginBottom: 12,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  productCard: {
    flex: 1, backgroundColor: '#fff', borderRadius: 12, padding: 10, margin: 4,
    borderWidth: 1, borderColor: '#F3F4F6',
  },
  orderCard: {
    backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 12,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  divider: { height: 1, backgroundColor: '#F3F4F6', marginVertical: 12 },
  wishCard: {
    flexDirection: 'row', backgroundColor: '#fff', borderRadius: 16,
    borderWidth: 1, borderColor: '#F3F4F6', overflow: 'hidden', alignItems: 'center',
  },
});
