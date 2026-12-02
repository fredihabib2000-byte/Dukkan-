'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/hooks/useStore';
import { ORDER_STATUS_LABEL, STATUS_COLOR, type Order } from '@/lib/types';

function LicenseCard({ expiresAt, activatedAt }: { expiresAt: string | null; activatedAt: string | null }) {
  if (!expiresAt) return null;
  const days = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000);
  const activatedStr = activatedAt
    ? new Date(activatedAt).toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' })
    : null;
  const expiryStr = new Date(expiresAt).toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' });

  if (days < 0)
    return (
      <div className="mb-6 bg-red-50 border border-red-200 rounded-2xl px-5 py-4 flex items-center gap-3">
        <span className="text-2xl">🔴</span>
        <div>
          <p className="font-bold text-red-700">License expired</p>
          <p className="text-sm text-red-500 mt-0.5">Contact your Dukkan provider to renew.</p>
        </div>
      </div>
    );

  const color = days <= 7 ? 'red' : days <= 30 ? 'orange' : 'green';
  const colorMap = {
    red:    { bg:'bg-red-50',    border:'border-red-200',    text:'text-red-700',    sub:'text-red-500',    pill:'bg-red-100 text-red-700'    },
    orange: { bg:'bg-orange-50', border:'border-orange-200', text:'text-orange-700', sub:'text-orange-500', pill:'bg-orange-100 text-orange-700' },
    green:  { bg:'bg-green-50',  border:'border-green-200',  text:'text-green-800',  sub:'text-green-600',  pill:'bg-green-100 text-green-700'  },
  }[color];

  return (
    <div className={`mb-6 ${colorMap.bg} border ${colorMap.border} rounded-2xl px-5 py-4`}>
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <span className={`text-2xl ${days <= 7 ? 'animate-pulse' : ''}`}>🔑</span>
          <div>
            <p className={`font-bold ${colorMap.text}`}>
              {days <= 7 ? `⚠️ Expires in ${days} day${days !== 1 ? 's' : ''}!` : `License active — ${days} days remaining`}
            </p>
            <p className={`text-xs ${colorMap.sub} mt-0.5`}>
              {activatedStr && `Activated ${activatedStr} · `}Expires {expiryStr}
            </p>
          </div>
        </div>
        <span className={`text-sm font-black px-3 py-1 rounded-full ${colorMap.pill}`}>{days}d</span>
      </div>
    </div>
  );
}

function StatCard({ icon, label, value, sub, accent }: { icon: string; label: string; value: string | number; sub?: string; accent?: boolean }) {
  return (
    <div className={`rounded-2xl p-6 shadow-sm border ${accent ? 'bg-brand-600 border-brand-500' : 'bg-white border-gray-100'}`}>
      <div className="text-2xl mb-3">{icon}</div>
      <p className={`text-sm font-medium ${accent ? 'text-brand-100' : 'text-gray-500'}`}>{label}</p>
      <p className={`text-3xl font-extrabold mt-1 ${accent ? 'text-white' : 'text-gray-900'}`}>{value}</p>
      {sub && <p className={`text-xs mt-1 ${accent ? 'text-brand-200' : 'text-gray-400'}`}>{sub}</p>}
    </div>
  );
}

function todayRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const end   = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  return { start: start.toISOString(), end: end.toISOString() };
}

function fmt(d: Date) {
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
}

type DayOrder = Order & { order_items?: { product_name: string; quantity: number; total: number }[] };

export default function DashboardPage() {
  const { store } = useStore();
  const [loading, setLoading] = useState(true);

  // All-time stats
  const [allRevenue, setAllRevenue]   = useState(0);
  const [allDelivered, setAllDelivered] = useState(0);
  const [products, setProducts]       = useState(0);
  const [pending, setPending]         = useState(0);

  // Today's stats
  const [todayOrders, setTodayOrders]     = useState<DayOrder[]>([]);
  const [todayRevenue, setTodayRevenue]   = useState(0);
  const [todayDelivered, setTodayDelivered] = useState(0);

  // Recent orders
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);

  // License
  const [licenseExpiresAt, setLicenseExpiresAt]     = useState<string | null>(null);
  const [licenseActivatedAt, setLicenseActivatedAt] = useState<string | null>(null);
  const [suspended, setSuspended] = useState(false);

  const router = useRouter();
  const [eodTime, setEodTime] = useState<string | null>(null);
  const [showEodConfirm, setShowEodConfirm] = useState(false);

  useEffect(() => {
    if (!store) return;
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: lc } = await supabase
          .from('license_codes').select('expires_at, used_at, suspended_at')
          .eq('used_by', user.id).maybeSingle();
        if (lc?.expires_at)   setLicenseExpiresAt(lc.expires_at);
        if (lc?.used_at)      setLicenseActivatedAt(lc.used_at);
        if (lc?.suspended_at) setSuspended(true);
      }

      const { start, end } = todayRange();

      const [allOrdersRes, productsRes, pendingRes, recentRes, todayRes] = await Promise.all([
        supabase.from('orders').select('total').eq('store_id', store.id).eq('status', 'delivered'),
        supabase.from('products').select('id', { count: 'exact' }).eq('store_id', store.id),
        supabase.from('orders').select('id', { count: 'exact' }).eq('store_id', store.id).eq('status', 'pending'),
        supabase.from('orders')
          .select('*, order_items(*)')
          .eq('store_id', store.id)
          .order('created_at', { ascending: false }).limit(5),
        supabase.from('orders')
          .select('*, order_items(*)')
          .eq('store_id', store.id)
          .gte('created_at', start)
          .lte('created_at', end)
          .order('created_at', { ascending: false }),
      ]);

      const rev = (allOrdersRes.data ?? []).reduce((s, o) => s + Number(o.total), 0);
      setAllRevenue(rev);
      setAllDelivered(allOrdersRes.data?.length ?? 0);
      setProducts(productsRes.count ?? 0);
      setPending(pendingRes.count ?? 0);
      setRecentOrders((recentRes.data ?? []) as Order[]);

      const todays = (todayRes.data ?? []) as DayOrder[];
      setTodayOrders(todays);
      const tRev = todays.filter(o => o.status === 'delivered').reduce((s, o) => s + Number(o.total), 0);
      setTodayRevenue(tRev);
      setTodayDelivered(todays.filter(o => o.status === 'delivered').length);

      try {
        const eodKey = `eod_ts_${store.id}`;
        const ts = localStorage.getItem(eodKey);
        if (ts) {
          const elapsed = Date.now() - Number(ts);
          if (elapsed < 12 * 60 * 60 * 1000) {
            // within 12 hours — show closed time
            setEodTime(new Date(Number(ts)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
          }
        }
      } catch {}
      setLoading(false);
    };
    load();
  }, [store]);

  const confirmEOD = () => {
    if (!store) return;
    const now = Date.now();
    const timeLabel = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    try {
      const eodKey = `eod_ts_${store.id}`;
      localStorage.setItem(eodKey, String(now));
    } catch {}
    setEodTime(timeLabel);
    setShowEodConfirm(false);
    router.push('/dashboard/reports?period=today');
  };

  const today = new Date();
  const todayLabel = fmt(today);
  const isEvening = today.getHours() >= 17; // 5pm+

  if (loading) return <div className="p-8 text-gray-400">Loading…</div>;

  if (suspended) return (
    <div className="p-8 flex flex-col items-center justify-center min-h-[60vh] gap-4">
      <div className="text-6xl">🔒</div>
      <h2 className="text-2xl font-extrabold text-red-600">Account Suspended</h2>
      <p className="text-gray-500 text-center max-w-sm">Your account has been suspended. Please contact the administrator to restore access.</p>
    </div>
  );

  return (
    <>
    <div className="p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
        <h1 className="text-2xl font-extrabold text-gray-900">Overview</h1>
        <p className="text-gray-500 text-sm">Welcome back, {store?.name ?? 'store owner'} 👋</p>
      </div>

      {/* Today date banner + EOD button */}
      <div className={`mb-6 rounded-2xl px-6 py-5 flex items-center justify-between gap-4 ${
        eodTime ? 'bg-gray-900' : isEvening ? 'bg-orange-950' : 'bg-gray-900'
      }`}>
        <div>
          <p className="text-gray-400 text-xs font-semibold uppercase tracking-widest">Today</p>
          <p className="text-xl font-extrabold mt-0.5 text-white">{todayLabel}</p>
          {!eodTime && isEvening && (
            <p className="text-orange-300 text-xs mt-1 font-semibold">⚠️ Don't forget to close the day!</p>
          )}
        </div>
        {eodTime ? (
          <div className="bg-white/10 rounded-xl px-4 py-2.5 text-center flex-shrink-0">
            <p className="text-xs text-gray-300 mb-0.5">Day closed</p>
            <p className="text-sm font-bold text-white">✅ {eodTime}</p>
          </div>
        ) : (
          <button
            onClick={() => setShowEodConfirm(true)}
            className={`flex-shrink-0 font-bold px-6 py-3 rounded-xl text-sm transition ${
              isEvening
                ? 'bg-orange-400 hover:bg-orange-300 text-gray-900 animate-pulse shadow-lg shadow-orange-900/50'
                : 'bg-white text-gray-900 hover:bg-gray-100'
            }`}
          >
            🌙 End of Day
          </button>
        )}
      </div>

      <LicenseCard expiresAt={licenseExpiresAt} activatedAt={licenseActivatedAt} />

      {/* Today's stats */}
      <div className="mb-2">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3">📅 Today's Activity</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <StatCard icon="🛒" label="Orders Today"     value={todayOrders.length} accent />
          <StatCard icon="💰" label="Revenue Today"    value={`$${todayRevenue.toFixed(2)}`} accent />
          <StatCard icon="✅" label="Delivered Today"  value={todayDelivered} />
          <StatCard icon="⏳" label="Pending Now"      value={pending} sub="Need action" />
        </div>
      </div>

      {/* All-time stats */}
      <div className="mb-8">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3">📊 All Time</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon="📦" label="Total Delivered"  value={allDelivered} />
          <StatCard icon="💵" label="Total Revenue"    value={`$${allRevenue.toFixed(2)}`} />
          <StatCard icon="🏷️" label="Products"         value={products} />
          <StatCard icon="📈" label="Total Orders Today" value={todayOrders.length} sub={`${todayDelivered} delivered`} />
        </div>
      </div>

      {/* Recent orders */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-bold text-gray-900">Recent Orders</h2>
          <a href="/dashboard/orders" className="text-brand-600 text-sm font-semibold hover:underline">View all →</a>
        </div>
        {recentOrders.length === 0 ? (
          <div className="p-12 text-center text-gray-400">No orders yet</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs font-semibold text-gray-500 uppercase tracking-wide">
              <tr>
                <th className="px-6 py-3 text-left">Customer</th>
                <th className="px-6 py-3 text-left">Items</th>
                <th className="px-6 py-3 text-left">Total</th>
                <th className="px-6 py-3 text-left">Status</th>
                <th className="px-6 py-3 text-left">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {recentOrders.map(order => (
                <tr key={order.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 font-medium text-gray-900">{order.customer_name ?? 'Guest'}</td>
                  <td className="px-6 py-4 text-gray-500">{order.order_items?.length ?? 0} items</td>
                  <td className="px-6 py-4 font-bold">${Number(order.total).toFixed(2)}</td>
                  <td className="px-6 py-4">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${STATUS_COLOR[order.status]}`}>
                      {ORDER_STATUS_LABEL[order.status]}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-gray-400">
                    {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

    </div>

    {/* EOD Confirmation Modal */}
    {showEodConfirm && (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 flex flex-col gap-4">
          <div className="text-center">
            <div className="text-5xl mb-3">🌙</div>
            <h2 className="text-xl font-extrabold text-gray-900">Close the Day?</h2>
            <p className="text-gray-500 text-sm mt-2">
              Are you sure you want to end today&apos;s work? This action is recorded for today.
            </p>
          </div>
          <div className="flex gap-3 mt-2">
            <button
              onClick={() => setShowEodConfirm(false)}
              className="flex-1 py-3 rounded-xl border border-gray-200 text-gray-700 font-semibold hover:bg-gray-50 transition"
            >
              Cancel
            </button>
            <button
              onClick={confirmEOD}
              className="flex-1 py-3 rounded-xl bg-gray-900 text-white font-bold hover:bg-gray-800 transition"
            >
              Yes, Close Day
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
