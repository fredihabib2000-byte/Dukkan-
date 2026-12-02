'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/hooks/useStore';
import { Sidebar } from '@/components/Sidebar';

const ADMIN_EMAIL = 'fredihabib2000@gmail.com';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { store, loading } = useStore();
  const [authChecked, setAuthChecked] = useState(false);
  const [suspended, setSuspended] = useState(false);

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;

    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) { router.push('/'); return; }
      if (user.email === ADMIN_EMAIL) { router.push('/admin'); return; }

      const { data: lc } = await supabase
        .from('license_codes')
        .select('suspended_at')
        .eq('used_by', user.id)
        .maybeSingle();
      if (lc?.suspended_at) setSuspended(true);
      setAuthChecked(true);

      // Real-time: watch for suspension changes while user is active
      channel = supabase
        .channel('license-suspend-watch')
        .on('postgres_changes', {
          event: 'UPDATE',
          schema: 'public',
          table: 'license_codes',
          filter: `used_by=eq.${user.id}`,
        }, (payload) => {
          if (payload.new?.suspended_at) setSuspended(true);
          else setSuspended(false);
        })
        .subscribe();
    });

    return () => { if (channel) supabase.removeChannel(channel); };
  }, [router]);

  useEffect(() => {
    if (!loading && authChecked && !store && !suspended) {
      router.push('/signup');
    }
  }, [loading, authChecked, store, suspended, router]);

  if (loading || !authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-brand-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (suspended) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-gray-50 p-8">
        <div className="text-7xl">🔒</div>
        <h1 className="text-3xl font-extrabold text-red-600">Account Suspended</h1>
        <p className="text-gray-500 text-center max-w-sm text-lg">
          Your account has been suspended. Please contact the administrator to restore access.
        </p>
      </div>
    );
  }

  if (!store) return null;

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar store={store} />
      <main className="flex-1 overflow-y-auto bg-gray-50">
        {children}
      </main>
    </div>
  );
}
