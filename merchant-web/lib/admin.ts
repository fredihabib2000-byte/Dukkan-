import { supabase } from '@/lib/supabase';

// Platform admins live in public.platform_admins (see
// supabase/migrations/20261217000002_platform_admin.sql). This is only used
// to route the UI; every admin RPC must check is_platform_admin() itself.
export async function isPlatformAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_platform_admin');
  if (error) return false;
  return data === true;
}
