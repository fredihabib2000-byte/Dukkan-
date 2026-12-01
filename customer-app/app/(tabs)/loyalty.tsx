import { useEffect, useState, useRef } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  ActivityIndicator, Animated, Clipboard, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';

type StorePoints = { balance: number; threshold: number; discount_percent: number };
type Voucher = { id: string; code: string; discount_percent: number; created_at: string };

function ProgressBar({ progress }: { progress: number }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: Math.min(progress, 1),
      duration: 1000,
      useNativeDriver: false,
    }).start();
  }, [progress]);
  return (
    <View style={bar.track}>
      <Animated.View style={[bar.fill, { width: anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
    </View>
  );
}

const bar = StyleSheet.create({
  track: { height: 10, backgroundColor: '#D1FAE5', borderRadius: 5, overflow: 'hidden', marginTop: 10 },
  fill:  { height: 10, backgroundColor: '#16A34A', borderRadius: 5 },
});

function CounterText({ target }: { target: number }) {
  const anim = useRef(new Animated.Value(0)).current;
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    Animated.timing(anim, { toValue: target, duration: 1200, useNativeDriver: false }).start();
    const id = anim.addListener(({ value }) => setDisplay(Math.round(value)));
    return () => anim.removeListener(id);
  }, [target]);

  return (
    <Text style={s.pointsNum}>{display}</Text>
  );
}

export default function LoyaltyScreen() {
  const [loading, setLoading] = useState(true);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [pts, setPts]       = useState<StorePoints | null>(null);
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [copied, setCopied]  = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setAuthed(false); setLoading(false); return; }
      setAuthed(true);

      const [{ data: ledger }, { data: configs }, { data: voucs }] = await Promise.all([
        supabase.from('points_ledger').select('store_id, points').eq('user_id', session.user.id),
        supabase.from('points_config').select('store_id, points_threshold, discount_percent, enabled'),
        supabase.from('vouchers')
          .select('id, code, discount_percent, is_used, created_at')
          .eq('user_id', session.user.id).eq('is_used', false).order('created_at', { ascending: false }),
      ]);

      if (ledger && configs) {
        const balMap: Record<string, number> = {};
        (ledger as any[]).forEach(r => { balMap[r.store_id] = (balMap[r.store_id] ?? 0) + r.points; });
        const cfg = (configs as any[]).find(c => c.enabled);
        if (cfg) {
          setPts({
            balance: Math.max(0, balMap[cfg.store_id] ?? 0),
            threshold: cfg.points_threshold ?? 100,
            discount_percent: cfg.discount_percent ?? 10,
          });
        }
      }

      if (voucs) setVouchers(voucs as Voucher[]);
      setLoading(false);
    };
    load();
  }, []);

  const copyCode = (code: string) => {
    Clipboard.setString(code);
    setCopied(code);
    setTimeout(() => setCopied(null), 2500);
  };

  if (loading) return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff' }}>
      <ActivityIndicator color="#16A34A" size="large" />
    </View>
  );

  if (!authed) return (
    <SafeAreaView style={s.container}>
      <View style={s.guestBox}>
        <Text style={s.guestIcon}>⭐</Text>
        <Text style={s.guestTitle}>Sign in to earn points</Text>
        <Text style={s.guestSub}>Earn loyalty points on every order and get exclusive discounts.</Text>
        <TouchableOpacity style={s.guestBtn} onPress={() => router.push('/(auth)/login')}>
          <Text style={s.guestBtnTxt}>Sign In</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );

  const progress = pts ? pts.balance / pts.threshold : 0;
  const remaining = pts ? Math.max(0, pts.threshold - pts.balance) : 0;

  return (
    <SafeAreaView style={s.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>

        {/* Header */}
        <View style={s.header}>
          <Text style={s.headerTitle}>Loyalty</Text>
          <Text style={s.headerSub}>Earn points, get rewards</Text>
        </View>

        {/* Points card */}
        <View style={s.card}>
          <View style={s.starRow}>
            <Ionicons name="star" size={20} color="#F59E0B" />
            <Text style={s.cardTitle}>Your Points</Text>
          </View>

          <View style={s.pointsRow}>
            {pts ? <CounterText target={pts.balance} /> : <Text style={s.pointsNum}>0</Text>}
            <Text style={s.pointsUnit}>pts</Text>
          </View>

          {pts ? (
            <>
              <ProgressBar progress={progress} />
              <View style={s.progressMeta}>
                <Text style={s.progressLeft}>
                  {remaining > 0 ? `${remaining} pts to next reward` : '🎉 Reward ready!'}
                </Text>
                <Text style={s.progressRight}>
                  {pts.balance}/{pts.threshold}
                </Text>
              </View>

              <View style={s.rewardInfo}>
                <Ionicons name="gift-outline" size={16} color="#16A34A" />
                <Text style={s.rewardTxt}>
                  Reach {pts.threshold} pts → get {pts.discount_percent}% off your next order
                </Text>
              </View>
            </>
          ) : (
            <Text style={s.noPoints}>Place your first order to start earning!</Text>
          )}
        </View>

        {/* How it works */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>How it works</Text>
          <View style={s.howRow}>
            <View style={s.howStep}>
              <View style={s.howIcon}><Text style={s.howEmoji}>🛒</Text></View>
              <Text style={s.howLabel}>Order</Text>
              <Text style={s.howDesc}>Earn points on every purchase</Text>
            </View>
            <View style={s.howArrow}><Ionicons name="chevron-forward" size={18} color="#D1FAE5" /></View>
            <View style={s.howStep}>
              <View style={s.howIcon}><Text style={s.howEmoji}>⭐</Text></View>
              <Text style={s.howLabel}>Collect</Text>
              <Text style={s.howDesc}>Accumulate {pts?.threshold ?? 100} points</Text>
            </View>
            <View style={s.howArrow}><Ionicons name="chevron-forward" size={18} color="#D1FAE5" /></View>
            <View style={s.howStep}>
              <View style={s.howIcon}><Text style={s.howEmoji}>🎁</Text></View>
              <Text style={s.howLabel}>Redeem</Text>
              <Text style={s.howDesc}>Get {pts?.discount_percent ?? 10}% off automatically</Text>
            </View>
          </View>
        </View>

        {/* Vouchers */}
        {vouchers.length > 0 && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Your Vouchers</Text>
            {vouchers.map(v => (
              <View key={v.id} style={s.voucherCard}>
                <View style={s.voucherLeft}>
                  <Text style={s.voucherPct}>{v.discount_percent}% OFF</Text>
                  <Text style={s.voucherDate}>
                    Earned {new Date(v.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[s.copyBtn, copied === v.code && s.copyBtnDone]}
                  onPress={() => copyCode(v.code)}
                  activeOpacity={0.8}
                >
                  <Text style={s.copyCode}>{v.code}</Text>
                  <Ionicons
                    name={copied === v.code ? 'checkmark-circle' : 'copy-outline'}
                    size={16}
                    color={copied === v.code ? '#16A34A' : '#6B7280'}
                  />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {/* My orders link */}
        <TouchableOpacity style={s.ordersLink} onPress={() => router.push('/(tabs)/orders')} activeOpacity={0.8}>
          <Ionicons name="receipt-outline" size={20} color="#16A34A" />
          <Text style={s.ordersLinkTxt}>View My Orders</Text>
          <Ionicons name="chevron-forward" size={18} color="#16A34A" />
        </TouchableOpacity>

      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container:    { flex: 1, backgroundColor: '#F9FAFB' },
  header:       { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  headerTitle:  { fontSize: 26, fontWeight: '800', color: '#111827' },
  headerSub:    { fontSize: 13, color: '#6B7280', marginTop: 2 },

  card: {
    marginHorizontal: 16, marginBottom: 16,
    backgroundColor: '#fff', borderRadius: 20,
    padding: 20, shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07,
    shadowRadius: 10, elevation: 4,
  },
  starRow:      { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  cardTitle:    { fontSize: 13, fontWeight: '700', color: '#374151' },
  pointsRow:    { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  pointsNum:    { fontSize: 56, fontWeight: '900', color: '#111827', letterSpacing: -2 },
  pointsUnit:   { fontSize: 18, fontWeight: '700', color: '#9CA3AF' },
  progressMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  progressLeft: { fontSize: 12, fontWeight: '600', color: '#16A34A' },
  progressRight:{ fontSize: 12, color: '#9CA3AF' },
  rewardInfo:   { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14, backgroundColor: '#F0FDF4', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  rewardTxt:    { fontSize: 12, color: '#15803D', fontWeight: '600', flex: 1 },
  noPoints:     { fontSize: 13, color: '#9CA3AF', marginTop: 16, textAlign: 'center' },

  section:      { marginHorizontal: 16, marginBottom: 16 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: '#111827', marginBottom: 12 },

  howRow:  { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, padding: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2 },
  howStep: { flex: 1, alignItems: 'center' },
  howIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F0FDF4', justifyContent: 'center', alignItems: 'center', marginBottom: 6 },
  howEmoji:{ fontSize: 20 },
  howLabel:{ fontSize: 12, fontWeight: '800', color: '#111827' },
  howDesc: { fontSize: 10, color: '#9CA3AF', textAlign: 'center', marginTop: 2 },
  howArrow:{ paddingHorizontal: 4 },

  voucherCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2 },
  voucherLeft: {},
  voucherPct:  { fontSize: 20, fontWeight: '900', color: '#16A34A' },
  voucherDate: { fontSize: 11, color: '#9CA3AF', marginTop: 2 },
  copyBtn:     { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#F3F4F6', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  copyBtnDone: { backgroundColor: '#F0FDF4' },
  copyCode:    { fontSize: 13, fontWeight: '800', color: '#374151', letterSpacing: 1 },

  ordersLink:    { marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 18, paddingVertical: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2 },
  ordersLinkTxt: { flex: 1, fontSize: 14, fontWeight: '700', color: '#16A34A' },

  guestBox:    { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  guestIcon:   { fontSize: 56, marginBottom: 16 },
  guestTitle:  { fontSize: 22, fontWeight: '800', color: '#111827', marginBottom: 8 },
  guestSub:    { fontSize: 14, color: '#6B7280', textAlign: 'center', marginBottom: 24, lineHeight: 22 },
  guestBtn:    { backgroundColor: '#16A34A', borderRadius: 14, paddingHorizontal: 32, paddingVertical: 14 },
  guestBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
