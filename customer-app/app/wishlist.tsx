import { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList,
  ActivityIndicator, Image, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useCartStore } from '@/store/cart';
import { WishlistItemSkeleton } from '@/components/Skeleton';

type WishlistItem = {
  id: string;
  product_id: string;
  products: {
    id: string;
    name: string;
    price: number;
    images: string[] | null;
    unit: string | null;
    store_id: string;
  };
};

export default function WishlistScreen() {
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const { addItem, storeId: cartStoreId } = useCartStore();

  const load = useCallback(async () => {
    setLoading(true);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setLoading(false); return; }

    const { data } = await supabase
      .from('wishlists')
      .select('id, product_id, products(id, name, price, images, unit, store_id)')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false });

    if (data) setItems(data as any);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const removeItem = async (wishlistId: string) => {
    await supabase.from('wishlists').delete().eq('id', wishlistId);
    setItems(prev => prev.filter(i => i.id !== wishlistId));
  };

  const handleAddToCart = (item: WishlistItem) => {
    const p = item.products;
    const sid = p.store_id;
    if (cartStoreId && cartStoreId !== sid) {
      Alert.alert('Different Store', 'Your cart has items from another store. Clear cart and add this?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear & Add', style: 'destructive', onPress: () => { addItem(p as any, sid); } },
      ]);
    } else {
      addItem(p as any, sid);
      Alert.alert('Added!', `${p.name} added to cart.`);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color="#374151" />
        </TouchableOpacity>
        <Text style={styles.title}>My Wishlist</Text>
        <View style={{ width: 36 }} />
      </View>

      {loading ? (
        <View style={{ padding: 16, gap: 12 }}>
          {[1,2,3].map(i => <WishlistItemSkeleton key={i} />)}
        </View>
      ) : items.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="heart-outline" size={64} color="#D1FAE5" />
          <Text style={styles.emptyTitle}>Your wishlist is empty</Text>
          <Text style={styles.emptySub}>Save items you love by tapping the ♡ on any product</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={i => i.id}
          contentContainerStyle={{ padding: 16, gap: 12 }}
          renderItem={({ item }) => {
            const p = item.products;
            const img = p.images?.[0];
            return (
              <TouchableOpacity
                style={styles.card}
                activeOpacity={0.85}
                onPress={() => router.push(`/product/${p.id}`)}
              >
                <View style={styles.imgWrap}>
                  {img ? (
                    <Image source={{ uri: img }} style={styles.img} resizeMode="contain" />
                  ) : (
                    <View style={[styles.img, styles.imgPlaceholder]}>
                      <Ionicons name="cube-outline" size={28} color="#D1FAE5" />
                    </View>
                  )}
                </View>
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={2}>{p.name}</Text>
                  {p.unit ? <Text style={styles.unit}>{p.unit}</Text> : null}
                  <Text style={styles.price}>${p.price.toFixed(2)}</Text>
                </View>
                <View style={styles.actions}>
                  <TouchableOpacity style={styles.addBtn} onPress={() => handleAddToCart(item)}>
                    <Ionicons name="cart-outline" size={18} color="#fff" />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.removeBtn} onPress={() => removeItem(item.id)}>
                    <Ionicons name="heart" size={18} color="#EF4444" />
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff',
    borderBottomWidth: 1, borderBottomColor: '#F3F4F6',
  },
  backBtn: { width: 36, height: 36, justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '800', color: '#111827' },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: '#374151' },
  emptySub: { fontSize: 14, color: '#9CA3AF', textAlign: 'center', lineHeight: 20 },

  card: {
    flexDirection: 'row', backgroundColor: '#fff', borderRadius: 16,
    borderWidth: 1, borderColor: '#F3F4F6', overflow: 'hidden', alignItems: 'center',
  },
  imgWrap: { width: 90, height: 90, backgroundColor: '#F9FAFB' },
  img: { width: 90, height: 90 },
  imgPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  info: { flex: 1, padding: 12 },
  name: { fontSize: 14, fontWeight: '700', color: '#111827', lineHeight: 20 },
  unit: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },
  price: { fontSize: 16, fontWeight: '800', color: '#16A34A', marginTop: 6 },
  actions: { flexDirection: 'column', gap: 8, paddingRight: 12 },
  addBtn: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#16A34A',
    justifyContent: 'center', alignItems: 'center',
  },
  removeBtn: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#FEE2E2',
    justifyContent: 'center', alignItems: 'center',
  },
});
