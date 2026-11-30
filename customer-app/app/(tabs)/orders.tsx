import { useEffect, useState, useCallback } from 'react';
import {
  View, Text, FlatList, StyleSheet, ActivityIndicator, TouchableOpacity,
  RefreshControl, TextInput, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { Order, ORDER_STATUS_COLOR, ORDER_STATUS_LABEL } from '@/lib/types';
import { OrderCardSkeleton } from '@/components/Skeleton';

type Period = 'today' | 'week' | 'month' | '3months' | 'custom';

const FILTERS: { key: Period; label: string }[] = [
  { key: 'today',   label: 'Today' },
  { key: 'week',    label: 'This Week' },
  { key: 'month',   label: 'This Month' },
  { key: '3months', label: '3 Months' },
  { key: 'custom',  label: 'Custom' },
];

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function getPeriodDates(period: Exclude<Period, 'custom'>): { from: string; to: string } {
  const now = new Date();
  const to = now.toISOString();
  if (period === 'today') {
    return { from: new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString(), to };
  }
  if (period === 'week') {
    const d = new Date(now); d.setDate(d.getDate() - 6); d.setHours(0, 0, 0, 0);
    return { from: d.toISOString(), to };
  }
  if (period === 'month') {
    return { from: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(), to };
  }
  // 3months
  const d = new Date(now); d.setMonth(d.getMonth() - 3); d.setHours(0, 0, 0, 0);
  return { from: d.toISOString(), to };
}

export default function OrdersScreen() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [userId, setUserId] = useState('');
  const [period, setPeriod] = useState<Period>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState(todayStr());

  const fetchOrders = useCallback(async (uid: string, p: Period, cFrom?: string, cTo?: string) => {
    let from: string | undefined;
    let to: string | undefined;

    if (p === 'custom') {
      if (cFrom) { const d = new Date(cFrom); d.setHours(0,0,0,0); from = d.toISOString(); }
      if (cTo)   { const d = new Date(cTo);   d.setHours(23,59,59,999); to = d.toISOString(); }
    } else {
      ({ from, to } = getPeriodDates(p));
    }

    let q = supabase
      .from('orders')
      .select('*, store:stores(name, logo_url), order_items(*)')
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(100);

    if (from) q = q.gte('created_at', from);
    if (to)   q = q.lte('created_at', to);

    const { data } = await q;
    if (data) setOrders(data as Order[]);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setAuthed(true);
        setUserId(session.user.id);
        fetchOrders(session.user.id, 'month');
      } else {
        setAuthed(false);
        setLoading(false);
      }
    });
  }, []);

  useEffect(() => {
    if (userId && period !== 'custom') {
      setLoading(true);
      fetchOrders(userId, period);
    }
  }, [period, userId]);

  const applyCustom = () => {
    if (!customFrom || !customTo || !userId) return;
    setLoading(true);
    fetchOrders(userId, 'custom', customFrom, customTo);
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchOrders(userId, period, customFrom, customTo);
  };

  if (authed === null) return <ActivityIndicator style={{ flex: 1 }} color="#16A34A" />;

  if (!authed) {
    return (
      <SafeAreaView style={[styles.container, { justifyContent: 'center', alignItems: 'center', gap: 16 }]}>
        <Ionicons name="receipt-outline" size={56} color="#D1FAE5" />
        <Text style={{ fontSize: 18, fontWeight: '700', color: '#111827' }}>Sign in to see your orders</Text>
        <Text style={{ color: '#6B7280', textAlign: 'center', paddingHorizontal: 32 }}>
          Create an account or sign in to track your orders
        </Text>
        <TouchableOpacity
          onPress={() => router.push('/(auth)/login')}
          style={{ backgroundColor: '#16A34A', paddingHorizontal: 32, paddingVertical: 14, borderRadius: 14 }}
        >
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>Sign In</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>My Orders</Text>

      {/* Period filter chips */}
      <View style={styles.filterRow}>
        {FILTERS.map(f => (
          <TouchableOpacity
            key={f.key}
            style={[styles.filterBtn, period === f.key && styles.filterBtnActive]}
            onPress={() => setPeriod(f.key)}
          >
            <Text style={[styles.filterText, period === f.key && styles.filterTextActive]}>{f.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Custom date pickers */}
      {period === 'custom' && (
        <View style={styles.customRow}>
          <View style={styles.dateField}>
            <Text style={styles.dateLabel}>From</Text>
            <TextInput
              style={styles.dateInput}
              value={customFrom}
              onChangeText={setCustomFrom}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#9CA3AF"
              keyboardType="numeric"
              maxLength={10}
            />
          </View>
          <Ionicons name="arrow-forward" size={16} color="#9CA3AF" />
          <View style={styles.dateField}>
            <Text style={styles.dateLabel}>To</Text>
            <TextInput
              style={styles.dateInput}
              value={customTo}
              onChangeText={setCustomTo}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#9CA3AF"
              keyboardType="numeric"
              maxLength={10}
            />
          </View>
          <TouchableOpacity
            style={[styles.applyBtn, (!customFrom || !customTo) && { opacity: 0.4 }]}
            onPress={applyCustom}
            disabled={!customFrom || !customTo}
          >
            <Text style={styles.applyText}>Apply</Text>
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <View style={styles.list}>
          {[1,2,3,4].map(i => <OrderCardSkeleton key={i} />)}
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(o) => o.id}
          renderItem={({ item }) => <OrderCard order={item} />}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#16A34A" />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="receipt-outline" size={48} color="#D1FAE5" />
              <Text style={styles.emptyText}>No orders in this period</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

function OrderCard({ order }: { order: Order }) {
  const statusColor = ORDER_STATUS_COLOR[order.status];
  const itemCount = order.order_items?.length ?? 0;
  const d = new Date(order.created_at);
  const date = d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });

  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.7} onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } } as any)}>
      <View style={styles.cardHeader}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Text style={styles.storeName}>{(order.store as any)?.name ?? 'Store'}</Text>
          <Text style={styles.date}>{date} · {time} · {itemCount} item{itemCount !== 1 ? 's' : ''}</Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: statusColor + '20' }]}>
          <Text style={[styles.statusText, { color: statusColor }]}>{ORDER_STATUS_LABEL[order.status]}</Text>
        </View>
      </View>
      <View style={styles.divider} />
      <View style={styles.cardFooter}>
        <Text style={styles.total}>${order.total.toFixed(2)}</Text>
        <View style={styles.cardRight}>
          {['pending','confirmed','preparing','delivering'].includes(order.status) && (
            <View style={styles.trackBtn}>
              <Ionicons name="navigate-outline" size={14} color="#16A34A" />
              <Text style={styles.trackText}>Track</Text>
            </View>
          )}
          <Ionicons name="chevron-forward" size={16} color="#D1D5DB" />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  title: { fontSize: 22, fontWeight: '800', color: '#111827', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },

  filterRow: { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 10, gap: 8, flexWrap: 'wrap' },
  filterBtn: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
    backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5E7EB',
  },
  filterBtnActive: { backgroundColor: '#16A34A', borderColor: '#16A34A' },
  filterText: { fontSize: 13, fontWeight: '600', color: '#6B7280' },
  filterTextActive: { color: '#fff' },

  customRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginBottom: 12,
    backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB',
    padding: 12,
  },
  dateField: { flex: 1 },
  dateLabel: { fontSize: 10, fontWeight: '700', color: '#9CA3AF', marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
  dateInput: {
    fontSize: 13, color: '#111827', fontWeight: '600',
    borderBottomWidth: 1, borderBottomColor: '#E5E7EB', paddingBottom: 4,
  },
  applyBtn: {
    backgroundColor: '#16A34A', paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 10,
  },
  applyText: { color: '#fff', fontWeight: '700', fontSize: 13 },

  list: { paddingHorizontal: 16, paddingBottom: 24 },
  card: {
    backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 12,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  storeName: { fontSize: 16, fontWeight: '700', color: '#111827' },
  date: { fontSize: 13, color: '#6B7280', marginTop: 2 },
  statusBadge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, flexShrink: 0 },
  statusText: { fontSize: 12, fontWeight: '700' },
  divider: { height: 1, backgroundColor: '#F3F4F6', marginVertical: 12 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  total: { fontSize: 18, fontWeight: '800', color: '#111827' },
  trackBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#D1FAE5', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  trackText: { color: '#16A34A', fontWeight: '700', fontSize: 13 },
  empty: { alignItems: 'center', paddingTop: 60, gap: 12 },
  emptyText: { color: '#9CA3AF', fontSize: 16 },
});
