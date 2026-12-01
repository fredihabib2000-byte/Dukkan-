import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';

const STORE_SLUG = 'd-market';

export default function HomeScreen() {
  useEffect(() => {
    router.replace(`/store/${STORE_SLUG}`);
  }, []);

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F9FAFB' }}>
      <ActivityIndicator size="large" color="#16A34A" />
    </View>
  );
}
