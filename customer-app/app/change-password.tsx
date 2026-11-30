import { useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput,
  Alert, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';

export default function ChangePasswordScreen() {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  const handleChange = async () => {
    if (!oldPassword || !newPassword || !confirmPassword) {
      Alert.alert('Missing fields', 'Please fill in all fields.');
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert('Too short', 'New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Mismatch', 'New password and confirm password do not match.');
      return;
    }

    setLoading(true);

    // Re-authenticate with old password to verify it
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user?.email) {
      Alert.alert('Error', 'Session expired. Please sign in again.');
      setLoading(false);
      return;
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: session.user.email,
      password: oldPassword,
    });

    if (signInError) {
      Alert.alert('Wrong password', 'The current password you entered is incorrect.');
      setLoading(false);
      return;
    }

    // Update to new password
    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });

    setLoading(false);

    if (updateError) {
      Alert.alert('Error', updateError.message);
    } else {
      Alert.alert('Password changed', 'Your password has been updated successfully.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    }
  };

  const handleResetEmail = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user?.email) {
      Alert.alert('Error', 'Session expired. Please sign in again.');
      return;
    }

    Alert.alert(
      'Send reset email',
      `A password reset link will be sent to:\n${session.user.email}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send',
          onPress: async () => {
            setResetLoading(true);
            const { error } = await supabase.auth.resetPasswordForEmail(session.user.email!);
            setResetLoading(false);
            if (error) {
              Alert.alert('Error', error.message);
            } else {
              Alert.alert('Email sent', `Check your inbox at ${session.user.email} and follow the link to reset your password.`);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={22} color="#374151" />
            </TouchableOpacity>
            <Text style={styles.title}>Change Password</Text>
            <View style={{ width: 36 }} />
          </View>

          <View style={styles.card}>
            <View style={styles.iconRow}>
              <View style={styles.iconWrap}>
                <Ionicons name="lock-closed-outline" size={32} color="#16A34A" />
              </View>
              <Text style={styles.cardTitle}>Set new password</Text>
              <Text style={styles.cardSub}>Enter your current password to verify, then choose a new one.</Text>
            </View>

            {/* Current password */}
            <View style={styles.fieldWrap}>
              <Text style={styles.label}>Current Password</Text>
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={oldPassword}
                  onChangeText={setOldPassword}
                  secureTextEntry={!showOld}
                  placeholder="Enter current password"
                  placeholderTextColor="#9CA3AF"
                  autoCapitalize="none"
                />
                <TouchableOpacity onPress={() => setShowOld(v => !v)} style={styles.eyeBtn}>
                  <Ionicons name={showOld ? 'eye-off-outline' : 'eye-outline'} size={20} color="#9CA3AF" />
                </TouchableOpacity>
              </View>
            </View>

            {/* New password */}
            <View style={styles.fieldWrap}>
              <Text style={styles.label}>New Password</Text>
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry={!showNew}
                  placeholder="Min. 6 characters"
                  placeholderTextColor="#9CA3AF"
                  autoCapitalize="none"
                />
                <TouchableOpacity onPress={() => setShowNew(v => !v)} style={styles.eyeBtn}>
                  <Ionicons name={showNew ? 'eye-off-outline' : 'eye-outline'} size={20} color="#9CA3AF" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Confirm password */}
            <View style={styles.fieldWrap}>
              <Text style={styles.label}>Confirm New Password</Text>
              <View style={[
                styles.inputRow,
                confirmPassword.length > 0 && newPassword !== confirmPassword && styles.inputError,
              ]}>
                <TextInput
                  style={styles.input}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry={!showConfirm}
                  placeholder="Repeat new password"
                  placeholderTextColor="#9CA3AF"
                  autoCapitalize="none"
                />
                <TouchableOpacity onPress={() => setShowConfirm(v => !v)} style={styles.eyeBtn}>
                  <Ionicons name={showConfirm ? 'eye-off-outline' : 'eye-outline'} size={20} color="#9CA3AF" />
                </TouchableOpacity>
              </View>
              {confirmPassword.length > 0 && newPassword !== confirmPassword && (
                <Text style={styles.errorText}>Passwords do not match</Text>
              )}
            </View>

            <TouchableOpacity
              style={[styles.saveBtn, loading && { opacity: 0.6 }]}
              onPress={handleChange}
              disabled={loading}
            >
              <Text style={styles.saveBtnText}>{loading ? 'Saving…' : 'Change Password'}</Text>
            </TouchableOpacity>
          </View>

          {/* Forgot / Reset via email */}
          <View style={styles.resetWrap}>
            <Text style={styles.resetLabel}>Forgot your current password?</Text>
            <TouchableOpacity
              style={[styles.resetBtn, resetLoading && { opacity: 0.6 }]}
              onPress={handleResetEmail}
              disabled={resetLoading}
            >
              <Ionicons name="mail-outline" size={18} color="#16A34A" />
              <Text style={styles.resetBtnText}>{resetLoading ? 'Sending…' : 'Send reset link to my email'}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
  title: { fontSize: 17, fontWeight: '800', color: '#111827' },

  card: {
    margin: 16, backgroundColor: '#fff', borderRadius: 20,
    padding: 24, borderWidth: 1, borderColor: '#F3F4F6',
  },
  iconRow: { alignItems: 'center', marginBottom: 24, gap: 8 },
  iconWrap: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: '#F0FDF4',
    justifyContent: 'center', alignItems: 'center', marginBottom: 4,
  },
  cardTitle: { fontSize: 18, fontWeight: '800', color: '#111827' },
  cardSub: { fontSize: 13, color: '#6B7280', textAlign: 'center', lineHeight: 20 },

  fieldWrap: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '600', color: '#374151', marginBottom: 6 },
  inputRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#F9FAFB', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB',
    paddingLeft: 14,
  },
  inputError: { borderColor: '#FCA5A5' },
  input: { flex: 1, paddingVertical: 13, fontSize: 15, color: '#111827' },
  eyeBtn: { paddingHorizontal: 14, paddingVertical: 13 },
  errorText: { fontSize: 12, color: '#EF4444', marginTop: 4 },

  saveBtn: {
    backgroundColor: '#16A34A', borderRadius: 14, paddingVertical: 15,
    alignItems: 'center', marginTop: 8,
  },
  saveBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },

  resetWrap: { marginHorizontal: 16, alignItems: 'center', gap: 12 },
  resetLabel: { fontSize: 13, color: '#6B7280' },
  resetBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#F0FDF4', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 20,
    borderWidth: 1, borderColor: '#BBF7D0',
  },
  resetBtnText: { color: '#16A34A', fontWeight: '700', fontSize: 14 },
});
