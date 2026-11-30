import { useEffect, useState, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Alert, ActivityIndicator,
  ScrollView, Animated, Clipboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';

type Profile = { full_name: string | null; phone: string | null };
type StorePoints = {
  store_id: string;
  store_name: string;
  balance: number;
  threshold: number;
  discount_percent: number;
  is_first: boolean;
};
type Voucher = {
  id: string;
  code: string;
  discount_percent: number;
  is_used: boolean;
  created_at: string;
  store_id: string;
  store_name: string;
};

function ProgressBar({ progress }: { progress: number }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: Math.min(progress, 1), duration: 800, useNativeDriver: false }).start();
  }, [progress]);
  return (
    <View style={{ height: 8, backgroundColor: '#D1FAE5', borderRadius: 4, marginTop: 8, overflow: 'hidden' }}>
      <Animated.View style={{
        height: 8, borderRadius: 4, backgroundColor: '#16A34A',
        width: anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
      }} />
    </View>
  );
}

export default function ProfileScreen() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [storePoints, setStorePoints] = useState<StorePoints[]>([]);
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [showFirstPoint, setShowFirstPoint] = useState(false);

  useEffect(() => {
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setAuthed(false); setLoading(false); return; }
      setAuthed(true);
      setEmail(session.user.email ?? '');

      const [{ data: prof }, { data: pts }, { data: configs }, { data: voucs }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', session.user.id).single(),
        supabase.from('points_ledger').select('store_id, points, reason, stores(name)').eq('user_id', session.user.id),
        supabase.from('points_config').select('store_id, points_threshold, discount_percent, enabled'),
        supabase.from('vouchers').select('id, code, discount_percent, is_used, created_at, store_id, stores(name)').eq('user_id', session.user.id).eq('is_used', false),
      ]);

      if (prof) setProfile(prof);

      if (pts && configs) {
        const balanceMap: Record<string, { name: string; balance: number; has_any: boolean }> = {};
        let firstPointFound = false;

        for (const r of pts as any[]) {
          const sid = r.store_id;
          if (!balanceMap[sid]) balanceMap[sid] = { name: r.stores?.name ?? sid, balance: 0, has_any: false };
          balanceMap[sid].balance += r.points;
          if (r.reason === 'first_order' && r.points > 0) firstPointFound = true;
          if (r.points > 0) balanceMap[sid].has_any = true;
        }

        if (firstPointFound) setShowFirstPoint(true);

        const rows: StorePoints[] = [];
        for (const cfg of configs as any[]) {
          if (!cfg.enabled) continue;
          const info = balanceMap[cfg.store_id];
          if (!info) continue;
          rows.push({
            store_id: cfg.store_id,
            store_name: info.name,
            balance: Math.max(0, info.balance),
            threshold: cfg.points_threshold ?? 100,
            discount_percent: cfg.discount_percent ?? 10,
            is_first: info.balance > 0 && info.balance < (cfg.points_threshold ?? 100),
          });
        }
        setStorePoints(rows.filter(r => r.balance > 0 || r.has_any).sort((a, b) => b.balance - a.balance));
      }

      if (voucs) {
        setVouchers((voucs as any[]).map(v => ({
          id: v.id,
          code: v.code,
          discount_percent: v.discount_percent,
          is_used: v.is_used,
          created_at: v.created_at,
          store_id: v.store_id,
          store_name: v.stores?.name ?? '',
        })));
      }

      setLoading(false);
    };
    load();
  }, []);

  const copyVoucher = (code: string) => {
    Clipboard.setString(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => supabase.auth.signOut() },
    ]);
  };

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#16A34A" />;

  if (!authed) {
    return (
      <SafeAreaView style={[styles.container, { justifyContent: 'center', alignItems: 'center', gap: 16 }]}>
        <Ionicons name="person-circle-outline" size={72} color="#D1FAE5" />
        <Text style={{ fontSize: 18, fontWeight: '700', color: '#111827' }}>Sign in to your account</Text>
        <Text style={{ color: '#6B7280', textAlign: 'center', paddingHorizontal: 32 }}>
          Sign in to manage your profile and view order history
        </Text>
        <TouchableOpacity onPress={() => router.push('/(auth)/login')}
          style={{ backgroundColor: '#16A34A', paddingHorizontal: 32, paddingVertical: 14, borderRadius: 14 }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>Sign In</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.push('/(auth)/signup')}>
          <Text style={{ color: '#16A34A', fontWeight: '600' }}>Create account</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const initials = (profile?.full_name ?? email).slice(0, 2).toUpperCase();

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <Text style={styles.title}>Profile</Text>

        <View style={styles.avatarSection}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <Text style={styles.name}>{profile?.full_name ?? 'User'}</Text>
          <Text style={styles.email}>{email}</Text>
        </View>

        {/* First point celebration */}
        {showFirstPoint && storePoints.length > 0 && (
          <View style={styles.celebCard}>
            <Text style={{ fontSize: 32, textAlign: 'center' }}>🎉</Text>
            <Text style={styles.celebTitle}>You earned your first point!</Text>
            <Text style={styles.celebSub}>Keep ordering to unlock discount vouchers!</Text>
          </View>
        )}

        {/* Active vouchers */}
        {vouchers.length > 0 && (
          <View style={styles.voucherSection}>
            <Text style={styles.sectionLabel}>🎟️ Your Vouchers</Text>
            {vouchers.map(v => (
              <View key={v.id} style={styles.voucherCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.voucherStore}>{v.store_name}</Text>
                  <Text style={styles.voucherCode}>{v.code}</Text>
                  <Text style={styles.voucherDiscount}>{v.discount_percent}% off your next order</Text>
                </View>
                <TouchableOpacity style={styles.copyBtn} onPress={() => copyVoucher(v.code)}>
                  <Ionicons name={copiedCode === v.code ? 'checkmark' : 'copy-outline'} size={18} color={copiedCode === v.code ? '#16A34A' : '#6B7280'} />
                  <Text style={[styles.copyText, copiedCode === v.code && { color: '#16A34A' }]}>
                    {copiedCode === v.code ? 'Copied!' : 'Copy'}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {/* Points progress per store */}
        {storePoints.length > 0 && (
          <View style={styles.pointsSection}>
            <Text style={styles.sectionLabel}>⭐ My Loyalty Points</Text>
            {storePoints.map(r => (
              <View key={r.store_id} style={styles.storePointsCard}>
                <View style={styles.pointsTopRow}>
                  <Text style={styles.pointsStoreName}>{r.store_name}</Text>
                  <Text style={styles.pointsBalance}>{r.balance} pts</Text>
                </View>
                <ProgressBar progress={r.balance / r.threshold} />
                <View style={styles.pointsBottomRow}>
                  <Text style={styles.pointsHint}>
                    {r.balance >= r.threshold
                      ? '✅ Voucher being generated!'
                      : `${r.threshold - r.balance} more pts → ${r.discount_percent}% voucher`}
                  </Text>
                  <Text style={styles.pointsMax}>{r.threshold} pts</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={styles.menu}>
          {[
            { icon: 'receipt-outline', label: 'Order History', onPress: () => router.push('/(tabs)/orders') },
            { icon: 'heart-outline', label: 'My Wishlist', onPress: () => router.push('/wishlist') },
            { icon: 'lock-closed-outline', label: 'Change Password', onPress: () => router.push('/change-password') },
            { icon: 'help-circle-outline', label: 'Help & Support', onPress: () => Alert.alert('Help & Support', 'Contact us on WhatsApp for support.') },
          ].map((item) => (
            <TouchableOpacity key={item.label} style={styles.menuItem} onPress={item.onPress}>
              <View style={styles.menuLeft}>
                <Ionicons name={item.icon as any} size={22} color="#374151" />
                <Text style={styles.menuLabel}>{item.label}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut}>
          <Ionicons name="log-out-outline" size={20} color="#EF4444" />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  title: { fontSize: 22, fontWeight: '800', color: '#111827', padding: 20, paddingBottom: 0 },
  avatarSection: { alignItems: 'center', paddingVertical: 24 },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#16A34A', justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  avatarText: { fontSize: 28, fontWeight: '800', color: '#fff' },
  name: { fontSize: 20, fontWeight: '700', color: '#111827' },
  email: { color: '#6B7280', marginTop: 4 },

  celebCard: {
    marginHorizontal: 16, marginBottom: 16, padding: 20, borderRadius: 16,
    backgroundColor: '#FFFBEB', borderWidth: 1.5, borderColor: '#FDE68A',
    alignItems: 'center', gap: 6,
  },
  celebTitle: { fontSize: 17, fontWeight: '800', color: '#92400E', textAlign: 'center' },
  celebSub: { fontSize: 13, color: '#B45309', textAlign: 'center' },

  sectionLabel: { fontSize: 14, fontWeight: '700', color: '#374151', marginBottom: 10, paddingHorizontal: 16 },

  voucherSection: { marginBottom: 16 },
  voucherCard: {
    flexDirection: 'row', alignItems: 'center',
    marginHorizontal: 16, marginBottom: 10, padding: 16,
    backgroundColor: '#fff', borderRadius: 16,
    borderWidth: 1.5, borderColor: '#6D28D9', borderStyle: 'dashed',
  },
  voucherStore: { fontSize: 11, color: '#8B5CF6', fontWeight: '600', marginBottom: 4 },
  voucherCode: { fontSize: 22, fontWeight: '900', color: '#5B21B6', letterSpacing: 2 },
  voucherDiscount: { fontSize: 12, color: '#6B7280', marginTop: 4 },
  copyBtn: { alignItems: 'center', gap: 4, paddingLeft: 12 },
  copyText: { fontSize: 11, color: '#6B7280', fontWeight: '600' },

  pointsSection: { marginBottom: 16 },
  storePointsCard: {
    marginHorizontal: 16, marginBottom: 10, padding: 16,
    backgroundColor: '#F0FDF4', borderRadius: 16, borderWidth: 1, borderColor: '#BBF7D0',
  },
  pointsTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pointsStoreName: { fontSize: 14, color: '#374151', fontWeight: '600' },
  pointsBalance: { fontSize: 16, fontWeight: '800', color: '#16A34A' },
  pointsBottomRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  pointsHint: { fontSize: 11, color: '#6B7280', flex: 1 },
  pointsMax: { fontSize: 11, color: '#9CA3AF' },

  menu: { backgroundColor: '#fff', borderRadius: 16, marginHorizontal: 16, marginBottom: 16, overflow: 'hidden' },
  menuItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  menuLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  menuLabel: { fontSize: 15, color: '#374151', fontWeight: '500' },
  signOutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, margin: 16, backgroundColor: '#FEE2E2', borderRadius: 12, padding: 14 },
  signOutText: { color: '#EF4444', fontWeight: '700', fontSize: 15 },
});
