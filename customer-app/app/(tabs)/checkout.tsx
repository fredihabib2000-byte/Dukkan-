import { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  TextInput, Alert, ActivityIndicator, Platform,
  PermissionsAndroid, Modal, Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useCartStore } from '@/store/cart';
import Geolocation from 'react-native-geolocation-service';

type DeliveryMode = 'now' | 'schedule';
type Instruction = 'write' | 'door' | 'call' | 'silent';

const uuid = (): string =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });

const isValidPhone = (p: string): boolean => {
  const stripped = p.replace(/\s/g, '');
  return stripped.length === 8 && /^[0-9]{8}$/.test(stripped);
};

const formatPhone = (text: string): string => {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)} ${digits.slice(2)}`;
  return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
};

const INSTRUCTIONS: { key: Instruction; icon: string; label: string }[] = [
  { key: 'write', icon: 'create-outline', label: 'Write instructions' },
  { key: 'door', icon: 'exit-outline', label: 'Leave at door' },
  { key: 'call', icon: 'call-outline', label: 'Call on arrival' },
  { key: 'silent', icon: 'notifications-off-outline', label: 'Do not ring' },
];

const ROLL_H = 56;
const hours12 = ['1','2','3','4','5','6','7','8','9','10','11','12'];
const mins60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function DrumRoll({ items, selectedIndex, onSelect }: {
  items: string[];
  selectedIndex: number;
  onSelect: (i: number) => void;
}) {
  const ref = useRef<any>(null);
  return (
    <View style={{ height: ROLL_H * 3, width: 88, overflow: 'hidden' }}>
      <View style={{
        position: 'absolute', top: ROLL_H, left: 0, right: 0, height: ROLL_H,
        borderTopWidth: 2, borderBottomWidth: 2, borderColor: '#16A34A',
      }} pointerEvents="none" />
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={ROLL_H}
        decelerationRate="fast"
        contentContainerStyle={{ paddingVertical: ROLL_H }}
        onLayout={() => ref.current?.scrollTo({ y: selectedIndex * ROLL_H, animated: false })}
        onMomentumScrollEnd={(e) => {
          const idx = Math.max(0, Math.min(items.length - 1,
            Math.round(e.nativeEvent.contentOffset.y / ROLL_H)));
          onSelect(idx);
        }}
      >
        {items.map((item, i) => (
          <View key={i} style={{ height: ROLL_H, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{
              fontSize: 38,
              fontWeight: i === selectedIndex ? '800' : '400',
              color: i === selectedIndex ? '#111827' : '#D1D5DB',
            }}>{item}</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

export default function CheckoutScreen() {
  const { items, total, storeId, clearCart } = useCartStore();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [building, setBuilding] = useState('');
  const [floor, setFloor] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [storeName, setStoreName] = useState('');
  const [deliveryFee, setDeliveryFee] = useState(2.00);
  const [freeDeliveryAbove, setFreeDeliveryAbove] = useState<number | null>(null);
  // One id per checkout attempt: retries after a network error reuse it so the
  // server returns the same order instead of creating a duplicate.
  const clientRef = useRef<string>(uuid());
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('now');
  const [instructions, setInstructions] = useState<Instruction[]>([]);
  const [showNotes, setShowNotes] = useState(false);
  const [scheduledTime, setScheduledTime] = useState('');
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [pickerHour, setPickerHour] = useState(12);   // 1-12
  const [pickerMinute, setPickerMinute] = useState(0); // 0-59
  const [pickerIsPM, setPickerIsPM] = useState(true);
  const [pickerDayOffset, setPickerDayOffset] = useState(0); // 0=today, 1=tomorrow, ...
  const [gpsLat, setGpsLat] = useState<number | null>(null);
  const [gpsLng, setGpsLng] = useState<number | null>(null);
  const [wishNumber, setWishNumber] = useState<string | null>(null);
  const [storePhone, setStorePhone] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'wish'>('cash');
  const [pointsBalance, setPointsBalance] = useState(0);
  const [pointsThreshold, setPointsThreshold] = useState(1000);
  const [discountPercent, setDiscountPercent] = useState(10);
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(false);
  const [redeemPoints, setRedeemPoints] = useState(false);
  const [voucherCode, setVoucherCode] = useState('');
  const [voucherDiscount, setVoucherDiscount] = useState(0);
  const [voucherApplied, setVoucherApplied] = useState(false);
  const [voucherError, setVoucherError] = useState('');

  const subtotal = total();
  const discountAmount = redeemPoints && pointsBalance >= pointsThreshold
    ? parseFloat((subtotal * discountPercent / 100).toFixed(2))
    : 0;
  const voucherAmount = voucherApplied ? parseFloat((subtotal * voucherDiscount / 100).toFixed(2)) : 0;
  // Preview only — place_order recomputes everything from the database.
  const effectiveDeliveryFee = freeDeliveryAbove != null && subtotal >= freeDeliveryAbove ? 0 : deliveryFee;
  const orderTotal = subtotal + effectiveDeliveryFee - discountAmount - voucherAmount;

  useEffect(() => {
    if (!storeId) return;
    supabase.from('stores').select('name, delivery_fee, free_delivery_above, wish_number, phone').eq('id', storeId).single()
      .then(({ data }) => {
        if (data) {
          setStoreName(data.name);
          setDeliveryFee(data.delivery_fee ?? 2.00);
          setFreeDeliveryAbove(data.free_delivery_above ?? null);
          setWishNumber(data.wish_number ?? null);
          setStorePhone(data.phone ?? null);
        }
      });
    supabase.rpc('get_store_points_config', { p_store_id: storeId }).then(({ data }) => {
      if (data) {
        setLoyaltyEnabled(data.enabled);
        setPointsThreshold(data.points_threshold ?? data.free_delivery_cost ?? 1000);
        setDiscountPercent(data.discount_percent ?? 10);
      }
    });
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        supabase.rpc('get_my_points', { p_store_id: storeId }).then(({ data }) => {
          if (typeof data === 'number') setPointsBalance(data);
        });
      }
    });
  }, [storeId]);

  const handleGetLocation = async () => {
    setLocating(true);
    try {
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          { title: 'Location', message: 'Used to auto-fill your delivery address.', buttonPositive: 'Allow' }
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) { setLocating(false); return; }
      }
      Geolocation.getCurrentPosition(
        async ({ coords: { latitude, longitude } }) => {
          setGpsLat(latitude);
          setGpsLng(longitude);
          try {
            const res = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&addressdetails=1`,
              { headers: { 'Accept-Language': 'en' } }
            );
            const data = await res.json();
            const a = data.address || {};
            const parts = [
              a.road || a.pedestrian || a.path,
              a.suburb || a.neighbourhood || a.quarter || a.village,
              a.city || a.town || a.county,
            ].filter(Boolean);
            setAddress(parts.join(', ') || data.display_name?.split(',').slice(0, 2).join(', ') || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
          } catch {
            setAddress(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
          }
          setLocating(false);
        },
        () => setLocating(false),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    } catch {
      setLocating(false);
    }
  };

  const toggleInstruction = (key: Instruction) => {
    setInstructions(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
    if (key === 'write') setShowNotes(true);
  };

  const handlePlaceOrder = async () => {
    if (!name.trim()) { Alert.alert('Required', 'Please enter your name'); return; }
    if (!phone.trim()) { Alert.alert('Required', 'Please enter your phone number'); return; }
    if (!isValidPhone(phone)) {
      Alert.alert('Invalid phone', 'Enter a valid Lebanese number (e.g. 71 123 456)');
      return;
    }
    if (!address.trim()) { Alert.alert('Required', 'Please enter a delivery address'); return; }
    if (deliveryMode === 'schedule' && !scheduledTime) { Alert.alert('Required', 'Please choose a delivery time'); return; }

    setLoading(true);

    const { data: { user } } = await supabase.auth.getUser();

    const fullAddress = [address, building, floor].filter(Boolean).join(', ');
    const otherInstructions = instructions.filter(k => k !== 'write');
    const instructionNote = otherInstructions.length > 0
      ? `[${otherInstructions.join(', ')}]${notes ? ' ' + notes : ''}`
      : notes || null;
    const deliveryNote = deliveryMode === 'schedule' && scheduledTime
      ? `Scheduled: ${scheduledTime}${instructionNote ? ' | ' + instructionNote : ''}`
      : instructionNote;

    const usePoints = redeemPoints && loyaltyEnabled && pointsBalance >= pointsThreshold && !!user?.id;

    // Prices, delivery fee, points and voucher are all computed and consumed
    // server side in one transaction (supabase/migrations/..._place_order.sql).
    const { data: placed, error } = await supabase.rpc('place_order', {
      p_store_id: storeId,
      p_items: items.map(item => ({ product_id: item.product.id, quantity: item.quantity })),
      p_customer_name: name.trim(),
      p_customer_phone: phone.trim(),
      p_delivery_address: fullAddress,
      p_delivery_lat: gpsLat,
      p_delivery_lng: gpsLng,
      p_notes: deliveryNote || null,
      p_payment_method: paymentMethod,
      p_voucher_code: voucherApplied && voucherCode.trim() ? voucherCode.trim() : null,
      p_redeem_points: usePoints,
      p_client_ref: clientRef.current,
    });

    if (error || !placed?.order_id) {
      setLoading(false);
      Alert.alert('Could not place order', error?.message || 'Please try again.');
      return;
    }

    // Server values win over the on-screen preview.
    const discountApplied = typeof placed.points_discount === 'number' ? placed.points_discount : (usePoints ? discountAmount : 0);
    const finalVoucherDiscount = typeof placed.voucher_discount === 'number' ? placed.voucher_discount : voucherAmount;
    const finalDeliveryFee = typeof placed.delivery_fee === 'number' ? placed.delivery_fee : effectiveDeliveryFee;
    const finalSubtotal = typeof placed.subtotal === 'number' ? placed.subtotal : subtotal;
    const finalTotal = typeof placed.total === 'number' ? placed.total : parseFloat(orderTotal.toFixed(2));

    clearCart();
    clientRef.current = uuid();
    setLoading(false);

    const itemsList = items.map(i => `• ${i.product.name} × ${i.quantity}`).join('\n');
    const mapsLine = gpsLat && gpsLng
      ? `\n🗺️ Maps: https://www.google.com/maps?q=${gpsLat},${gpsLng}`
      : '';
    const discountLine = discountApplied > 0
      ? `\nDiscount (${discountPercent}% pts): -$${discountApplied.toFixed(2)}`
      : '';
    const voucherLine = finalVoucherDiscount > 0
      ? `\n🎟️ Voucher (${voucherDiscount}%): -$${finalVoucherDiscount.toFixed(2)}`
      : '';
    const instructionLabels: Record<string, string> = {
      door: 'Leave at door',
      call: 'Call on arrival',
      silent: 'Do not ring',
    };
    const otherSelected = instructions.filter(k => k !== 'write');
    const instrLine = otherSelected.length > 0
      ? `\n📋 ${otherSelected.map(k => instructionLabels[k] ?? k).join(' · ')}`
      : '';
    const notesLine = notes.trim() ? `\n📝 ${notes.trim()}` : '';
    const scheduledLine = deliveryMode === 'schedule' && scheduledTime
      ? `\n⏰ Scheduled: ${scheduledTime}`
      : '';

    const storeMsg = encodeURIComponent(
      `🛒 *New Order — ${storeName}*\n\n${itemsList}\n\nSubtotal: $${finalSubtotal.toFixed(2)}\nDelivery: ${finalDeliveryFee === 0 ? 'Free' : '$' + finalDeliveryFee.toFixed(2)}${discountLine}${voucherLine}\n*Total: $${finalTotal.toFixed(2)}*\n\n📍 ${fullAddress}${mapsLine}\n📞 ${name.trim()} — ${phone.trim()}\n💳 ${paymentMethod === 'wish' ? 'Wish' : 'Cash on Delivery'}${scheduledLine}${instrLine}${notesLine}`
    );

    const toStore = () => {
      if (!storePhone) return;
      const digits = storePhone.replace(/\D/g, '');
      const num = digits.startsWith('961') ? digits : `961${digits}`;
      Linking.openURL(`whatsapp://send?phone=${num}&text=${storeMsg}`);
    };

    if (paymentMethod === 'wish' && wishNumber) {
      const wDigits = wishNumber.replace(/\D/g, '');
      const wNum = wDigits.startsWith('961') ? wDigits : `961${wDigits}`;
      const wishMsg = encodeURIComponent(
        `🛒 *New Order — ${storeName}*\n💜 Paid via Wish\n\n${itemsList}\n\nSubtotal: $${finalSubtotal.toFixed(2)}\nDelivery: ${finalDeliveryFee === 0 ? 'Free' : '$' + finalDeliveryFee.toFixed(2)}${discountLine}${voucherLine}\n*Total: $${finalTotal.toFixed(2)}*\n\n📍 ${fullAddress}${mapsLine}\n📞 ${name.trim()} — ${phone.trim()}${scheduledLine}${instrLine}${notesLine}`
      );
      const buttons: any[] = [
        { text: 'Confirm Wish Payment 💜', onPress: () => { Linking.openURL(`whatsapp://send?phone=${wNum}&text=${wishMsg}`); router.replace('/(tabs)/orders'); } },
      ];
      if (storePhone) {
        buttons.push({ text: 'Send Order to Store 📲', onPress: () => { toStore(); router.replace('/(tabs)/orders'); } });
      }
      buttons.push({ text: 'Done', onPress: () => router.replace('/(tabs)/orders') });
      Alert.alert('✅ Order Placed!', `Your order from ${storeName} is confirmed.`, buttons);
    } else {
      const buttons: any[] = [];
      if (storePhone) {
        buttons.push({ text: 'Send to Store on WhatsApp 📲', onPress: () => { toStore(); router.replace('/(tabs)/orders'); } });
      }
      buttons.push({ text: 'OK', onPress: () => router.replace('/(tabs)/orders') });
      Alert.alert('✅ Order Placed!', `Your order from ${storeName} has been placed successfully.`, buttons);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.headerBack}>
          <Ionicons name="chevron-back" size={24} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Checkout</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* Contact */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Contact</Text>
          <View style={styles.phoneRow}>
            <Ionicons name="person-outline" size={18} color="#6B7280" style={{ marginLeft: 12 }} />
            <TextInput
              style={styles.phoneInput}
              placeholder="Your name *"
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              placeholderTextColor="#9CA3AF"
            />
          </View>
          <View style={styles.phoneRow}>
            <Ionicons name="call-outline" size={18} color="#6B7280" style={{ marginLeft: 12 }} />
            <TextInput
              style={styles.phoneInput}
              placeholder="Phone number * (e.g. 71 123 456)"
              value={phone}
              onChangeText={(t) => setPhone(formatPhone(t))}
              keyboardType="phone-pad"
              maxLength={10}
              placeholderTextColor="#9CA3AF"
            />
          </View>
        </View>

        {/* Delivery Time */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery Time</Text>
          <View style={styles.modeRow}>
            <TouchableOpacity
              style={[styles.modeBtn, deliveryMode === 'now' && styles.modeBtnActive]}
              onPress={() => { setDeliveryMode('now'); setScheduledTime(''); }}
            >
              <Text style={[styles.modePrimary, deliveryMode === 'now' && styles.modeTextActive]}>Now</Text>
              <Text style={[styles.modeSecondary, deliveryMode === 'now' && { color: '#16A34A' }]}>In 15–30 mins</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeBtn, deliveryMode === 'schedule' && styles.modeBtnActive]}
              onPress={() => { setDeliveryMode('schedule'); setShowTimePicker(true); }}
            >
              <Text style={[styles.modePrimary, deliveryMode === 'schedule' && styles.modeTextActive]}>Schedule ahead</Text>
              <Text style={[styles.modeSecondary, deliveryMode === 'schedule' && { color: '#16A34A' }]}>
                {scheduledTime || 'Choose a time'}
              </Text>
            </TouchableOpacity>
          </View>
          {deliveryMode === 'schedule' && scheduledTime ? (
            <TouchableOpacity style={styles.changeTimeBtn} onPress={() => setShowTimePicker(true)}>
              <Ionicons name="time-outline" size={15} color="#16A34A" />
              <Text style={styles.changeTimeText}>Delivery at {scheduledTime} · Tap to change</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Delivery Address */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery Address</Text>
          <View style={styles.addressRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Street address *"
              value={address}
              onChangeText={setAddress}
              placeholderTextColor="#9CA3AF"
            />
            <TouchableOpacity style={styles.gpsBtn} onPress={handleGetLocation} disabled={locating}>
              {locating
                ? <ActivityIndicator size="small" color="#16A34A" />
                : <Ionicons name="locate-outline" size={20} color="#16A34A" />}
            </TouchableOpacity>
          </View>
          <View style={styles.row}>
            <TextInput style={[styles.input, styles.halfInput]} placeholder="Building" value={building} onChangeText={setBuilding} placeholderTextColor="#9CA3AF" />
            <TextInput style={[styles.input, styles.halfInput]} placeholder="Floor / Apt" value={floor} onChangeText={setFloor} placeholderTextColor="#9CA3AF" />
          </View>
        </View>

        {/* Instructions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery Instructions</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.instrList}>
            {INSTRUCTIONS.map(instr => {
              const active = instructions.includes(instr.key);
              return (
                <TouchableOpacity
                  key={instr.key}
                  style={[styles.instrCard, active && styles.instrCardActive]}
                  onPress={() => toggleInstruction(instr.key)}
                >
                  <Ionicons name={instr.icon as any} size={22} color={active ? '#16A34A' : '#374151'} />
                  <Text style={[styles.instrLabel, active && styles.instrLabelActive]}>{instr.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          {showNotes && (
            <TextInput
              style={[styles.input, styles.notesInput]}
              placeholder="Tell us here..."
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={3}
              placeholderTextColor="#9CA3AF"
            />
          )}
        </View>

        {/* Payment Method */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment Method</Text>
          <View style={styles.modeRow}>
            <TouchableOpacity
              style={[styles.modeBtn, paymentMethod === 'cash' && styles.modeBtnActive]}
              onPress={() => setPaymentMethod('cash')}
            >
              <Text style={[styles.modePrimary, paymentMethod === 'cash' && styles.modeTextActive]}>💵 Cash</Text>
              <Text style={[styles.modeSecondary, paymentMethod === 'cash' && { color: '#16A34A' }]}>Pay on delivery</Text>
            </TouchableOpacity>
            {wishNumber && (
              <TouchableOpacity
                style={[styles.modeBtn, paymentMethod === 'wish' && styles.modeBtnActive]}
                onPress={() => setPaymentMethod('wish')}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={{ width: 22, height: 22, borderRadius: 5, backgroundColor: '#E31E24', justifyContent: 'center', alignItems: 'center' }}>
                    <Text style={{ color: '#fff', fontWeight: '900', fontSize: 13, lineHeight: 16 }}>W</Text>
                  </View>
                  <Text style={[styles.modePrimary, paymentMethod === 'wish' && styles.modeTextActive]}>Wish</Text>
                </View>
                <Text style={[styles.modeSecondary, paymentMethod === 'wish' && { color: '#16A34A' }]}>Online transfer</Text>
              </TouchableOpacity>
            )}
          </View>
          {paymentMethod === 'wish' && wishNumber && (
            <View style={{ marginTop: 10, padding: 12, backgroundColor: '#F5F3FF', borderRadius: 12, borderWidth: 1, borderColor: '#DDD6FE' }}>
              <Text style={{ fontSize: 13, color: '#6D28D9', fontWeight: '600' }}>
                Transfer the total to Wish number:
              </Text>
              <Text style={{ fontSize: 20, fontWeight: '800', color: '#5B21B6', marginTop: 4, letterSpacing: 1 }}>
                {wishNumber}
              </Text>
              <Text style={{ fontSize: 11, color: '#8B5CF6', marginTop: 4 }}>
                After placing the order, you'll be asked to send confirmation on WhatsApp.
              </Text>
            </View>
          )}
        </View>

        {/* Voucher Code */}
        {loyaltyEnabled && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Voucher Code</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="Enter code (e.g. DKK-A3X9-7BQ2)"
                value={voucherCode}
                onChangeText={t => { setVoucherCode(t.toUpperCase()); setVoucherError(''); setVoucherApplied(false); setVoucherDiscount(0); }}
                autoCapitalize="characters"
                placeholderTextColor="#9CA3AF"
                editable={!voucherApplied}
              />
              {!voucherApplied ? (
                <TouchableOpacity
                  style={{ backgroundColor: '#16A34A', borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' }}
                  onPress={async () => {
                    if (!voucherCode.trim()) return;
                    const { data } = await supabase.rpc('apply_voucher', {
                      p_code: voucherCode.trim(),
                      p_store_id: storeId,
                      p_order_id: null,
                    });
                    if (data?.success) {
                      setVoucherDiscount(data.discount_percent);
                      setVoucherApplied(true);
                      setVoucherError('');
                    } else {
                      setVoucherError(data?.error ?? 'Invalid voucher code');
                    }
                  }}
                >
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>Apply</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={{ backgroundColor: '#FEE2E2', borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' }}
                  onPress={() => { setVoucherApplied(false); setVoucherDiscount(0); setVoucherCode(''); }}
                >
                  <Text style={{ color: '#EF4444', fontWeight: '700', fontSize: 13 }}>Remove</Text>
                </TouchableOpacity>
              )}
            </View>
            {voucherApplied && (
              <View style={{ backgroundColor: '#F0FDF4', borderRadius: 10, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 16 }}>🎟️</Text>
                <Text style={{ color: '#16A34A', fontWeight: '700', fontSize: 13 }}>
                  {voucherDiscount}% voucher applied! You save ${voucherAmount.toFixed(2)}
                </Text>
              </View>
            )}
            {!!voucherError && (
              <Text style={{ color: '#EF4444', fontSize: 12, fontWeight: '600' }}>{voucherError}</Text>
            )}
          </View>
        )}

        {/* Loyalty Points */}
        {loyaltyEnabled && pointsBalance > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Your Points</Text>
            <View style={[styles.phoneRow, { justifyContent: 'space-between', paddingRight: 12 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12 }}>
                <Text style={{ fontSize: 20 }}>⭐</Text>
                <View>
                  <Text style={{ fontWeight: '700', color: '#111827', fontSize: 15 }}>
                    {pointsBalance} pts
                  </Text>
                  <Text style={{ color: '#6B7280', fontSize: 12 }}>
                    {pointsBalance >= pointsThreshold
                      ? `Redeem for ${discountPercent}% off — save $${(subtotal * discountPercent / 100).toFixed(2)}!`
                      : `${pointsThreshold - pointsBalance} more pts for ${discountPercent}% off`}
                  </Text>
                </View>
              </View>
              {pointsBalance >= pointsThreshold && (
                <TouchableOpacity
                  onPress={() => setRedeemPoints(r => !r)}
                  style={{
                    backgroundColor: redeemPoints ? '#16A34A' : '#F3F4F6',
                    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10,
                  }}
                >
                  <Text style={{ color: redeemPoints ? '#fff' : '#374151', fontWeight: '700', fontSize: 13 }}>
                    {redeemPoints ? '✓ Applied' : 'Use points'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* Order Summary */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Order Summary</Text>
          {items.map(item => (
            <View key={item.product.id} style={styles.lineRow}>
              <Text style={styles.lineLabel} numberOfLines={1}>{item.product.name} × {item.quantity}</Text>
              <Text style={styles.lineValue}>${(item.product.price * item.quantity).toFixed(2)}</Text>
            </View>
          ))}
          <View style={styles.divider} />
          <View style={styles.lineRow}>
            <Text style={styles.lineLabel}>Subtotal</Text>
            <Text style={styles.lineValue}>${subtotal.toFixed(2)}</Text>
          </View>
          <View style={styles.lineRow}>
            <Text style={styles.lineLabel}>Delivery Charge</Text>
            <Text style={styles.lineValue}>
              {effectiveDeliveryFee === 0 ? 'Free' : `$${effectiveDeliveryFee.toFixed(2)}`}
            </Text>
          </View>
          {discountAmount > 0 && (
            <View style={styles.lineRow}>
              <Text style={styles.lineLabel}>Points Discount ({discountPercent}%)</Text>
              <Text style={[styles.lineValue, { color: '#16A34A' }]}>-${discountAmount.toFixed(2)}</Text>
            </View>
          )}
          {voucherAmount > 0 && (
            <View style={styles.lineRow}>
              <Text style={styles.lineLabel}>🎟️ Voucher ({voucherDiscount}%)</Text>
              <Text style={[styles.lineValue, { color: '#7C3AED' }]}>-${voucherAmount.toFixed(2)}</Text>
            </View>
          )}
          <View style={[styles.lineRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>${orderTotal.toFixed(2)}</Text>
          </View>
        </View>

      </ScrollView>

      {/* Sticky bottom */}
      <View style={styles.bottom}>
        <View>
          <Text style={styles.bottomLabel}>Total Payment</Text>
          <Text style={styles.bottomTotal}>${orderTotal.toFixed(2)}</Text>
        </View>
        <TouchableOpacity style={styles.placeBtn} onPress={handlePlaceOrder} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.placeBtnText}>Place order</Text>}
        </TouchableOpacity>
      </View>

      {/* Time Picker Modal */}
      <Modal visible={showTimePicker} transparent animationType="slide" onRequestClose={() => setShowTimePicker(false)}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setShowTimePicker(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Choose Delivery Time</Text>
              <TouchableOpacity onPress={() => setShowTimePicker(false)}>
                <Ionicons name="close" size={22} color="#374151" />
              </TouchableOpacity>
            </View>

            {/* Date chips — today + next 6 days */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.datechipsRow}>
              {Array.from({ length: 7 }, (_, i) => {
                const d = new Date();
                d.setDate(d.getDate() + i);
                const isToday = i === 0;
                const label = isToday
                  ? 'Today'
                  : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
                return (
                  <TouchableOpacity
                    key={i}
                    onPress={() => setPickerDayOffset(i)}
                    style={[styles.datechip, pickerDayOffset === i && styles.datechipActive]}
                  >
                    <Text style={[styles.datechipText, pickerDayOffset === i && styles.datechipTextActive]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.drumContainer}>
              <DrumRoll
                items={hours12}
                selectedIndex={pickerHour - 1}
                onSelect={(i) => setPickerHour(i + 1)}
              />
              <Text style={styles.drumColon}>:</Text>
              <DrumRoll
                items={mins60}
                selectedIndex={pickerMinute}
                onSelect={setPickerMinute}
              />
              <TouchableOpacity style={styles.ampmBtn} onPress={() => setPickerIsPM(p => !p)}>
                <Text style={styles.ampmText}>{pickerIsPM ? 'PM' : 'AM'}</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.confirmTimeBtn}
              onPress={() => {
                const h24 = pickerIsPM
                  ? (pickerHour === 12 ? 12 : pickerHour + 12)
                  : (pickerHour === 12 ? 0 : pickerHour);

                if (h24 < 8 || h24 > 22) {
                  Alert.alert('Invalid time', 'Please choose between 8:00 AM and 10:00 PM');
                  return;
                }

                // Validate not in the past (only for today)
                if (pickerDayOffset === 0) {
                  const now = new Date();
                  const chosen = new Date();
                  chosen.setHours(h24, pickerMinute, 0, 0);
                  if (chosen <= now) {
                    Alert.alert('Past time', 'Please choose a time in the future for today.');
                    return;
                  }
                }

                // Build date label
                const targetDate = new Date();
                targetDate.setDate(targetDate.getDate() + pickerDayOffset);
                const dateLabel = pickerDayOffset === 0
                  ? 'Today'
                  : targetDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

                setScheduledTime(`${dateLabel} at ${pickerHour}:${String(pickerMinute).padStart(2, '0')} ${pickerIsPM ? 'PM' : 'AM'}`);
                setShowTimePicker(false);
              }}
            >
              <Text style={styles.confirmTimeBtnText}>Confirm Time</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F4F6' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 8, paddingVertical: 10,
    backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#F3F4F6',
  },
  headerBack: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '800', color: '#111827' },
  scroll: { paddingVertical: 10, gap: 10, paddingBottom: 30 },

  section: { backgroundColor: '#fff', padding: 18, gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#111827' },

  phoneRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, backgroundColor: '#F9FAFB',
  },
  phoneInput: { flex: 1, padding: 12, fontSize: 15, color: '#111827' },

  modeRow: { flexDirection: 'row', gap: 10 },
  modeBtn: { flex: 1, borderWidth: 1.5, borderColor: '#E5E7EB', borderRadius: 12, padding: 14, alignItems: 'center', gap: 4 },
  modeBtnActive: { borderColor: '#16A34A' },
  modePrimary: { fontSize: 15, fontWeight: '700', color: '#111827' },
  modeTextActive: { color: '#16A34A' },
  modeSecondary: { fontSize: 12, color: '#9CA3AF' },
  changeTimeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10, backgroundColor: '#F0FDF4', borderRadius: 10 },
  changeTimeText: { fontSize: 13, color: '#16A34A', fontWeight: '600' },

  addressRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  gpsBtn: {
    width: 46, height: 46, borderRadius: 10, backgroundColor: '#F0FDF4',
    borderWidth: 1, borderColor: '#BBF7D0', justifyContent: 'center', alignItems: 'center',
  },

  input: { borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, padding: 12, fontSize: 15, color: '#111827', backgroundColor: '#F9FAFB' },
  row: { flexDirection: 'row', gap: 10 },
  halfInput: { flex: 1 },
  notesInput: { height: 80, textAlignVertical: 'top', marginTop: 4 },

  instrList: { gap: 10, paddingRight: 4 },
  instrCard: { width: 100, borderWidth: 1.5, borderColor: '#E5E7EB', borderRadius: 12, padding: 12, alignItems: 'center', gap: 6 },
  instrCardActive: { borderColor: '#16A34A', backgroundColor: '#F0FDF4' },
  instrLabel: { fontSize: 11, color: '#374151', textAlign: 'center', fontWeight: '500' },
  instrLabelActive: { color: '#16A34A', fontWeight: '700' },

  lineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lineLabel: { fontSize: 14, color: '#6B7280', flex: 1, marginRight: 8 },
  lineValue: { fontSize: 14, color: '#374151', fontWeight: '500' },
  divider: { height: 1, backgroundColor: '#F3F4F6' },
  totalRow: { paddingTop: 10, borderTopWidth: 1, borderTopColor: '#E5E7EB', marginTop: 4 },
  totalLabel: { fontSize: 16, fontWeight: '800', color: '#111827' },
  totalValue: { fontSize: 16, fontWeight: '800', color: '#111827' },

  bottom: {
    backgroundColor: '#fff', paddingHorizontal: 20, paddingVertical: 14, paddingBottom: 20,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderTopWidth: 1, borderTopColor: '#F3F4F6',
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, elevation: 8,
  },
  bottomLabel: { fontSize: 12, color: '#6B7280' },
  bottomTotal: { fontSize: 20, fontWeight: '800', color: '#111827', marginTop: 2 },
  placeBtn: { backgroundColor: '#16A34A', borderRadius: 14, paddingHorizontal: 32, paddingVertical: 14 },
  placeBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 20, borderBottomWidth: 1, borderBottomColor: '#F3F4F6',
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#111827' },

  datechipsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  datechip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1.5, borderColor: '#E5E7EB', backgroundColor: '#F9FAFB' },
  datechipActive: { borderColor: '#16A34A', backgroundColor: '#F0FDF4' },
  datechipText: { fontSize: 13, fontWeight: '600', color: '#6B7280' },
  datechipTextActive: { color: '#16A34A' },

  drumContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 24, paddingHorizontal: 20, gap: 8 },
  drumCol: { alignItems: 'center' },
  drumArrow: { padding: 8 },
  drumValue: { alignItems: 'center', paddingVertical: 4 },
  drumPrevNext: { fontSize: 22, color: '#D1D5DB', fontWeight: '600', lineHeight: 30 },
  drumCurrent: { fontSize: 56, fontWeight: '800', color: '#111827', lineHeight: 68, textAlign: 'center', width: 80, borderWidth: 0, padding: 0 },
  drumColon: { fontSize: 48, fontWeight: '800', color: '#111827', marginBottom: 8 },
  ampmBtn: { backgroundColor: '#F0FDF4', borderRadius: 14, paddingHorizontal: 18, paddingVertical: 14, borderWidth: 2, borderColor: '#16A34A', marginLeft: 12 },
  ampmText: { fontSize: 20, fontWeight: '800', color: '#16A34A' },
  confirmTimeBtn: { backgroundColor: '#16A34A', margin: 20, marginTop: 8, padding: 16, borderRadius: 14, alignItems: 'center' },
  confirmTimeBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
