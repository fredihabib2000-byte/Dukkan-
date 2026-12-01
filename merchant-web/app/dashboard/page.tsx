'use client';
import { useEffect, useState } from 'react';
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

  // End of Day modal
  const [eodOpen, setEodOpen] = useState(false);

  useEffect(() => {
    if (!store) return;
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: lc } = await supabase
          .from('license_codes').select('expires_at, used_at')
          .eq('used_by', user.id).maybeSingle();
        if (lc?.expires_at) setLicenseExpiresAt(lc.expires_at);
        if (lc?.used_at)    setLicenseActivatedAt(lc.used_at);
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

      setLoading(false);
    };
    load();
  }, [store]);

  if (loading) return <div className="p-8 text-gray-400">Loading…</div>;

  const today = new Date();
  const todayLabel = fmt(today);

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex items-start justify-between mb-6 flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Overview</h1>
          <p className="text-gray-500 mt-1">Welcome back, {store?.name ?? 'store owner'} 👋</p>
        </div>
        <button
          onClick={() => setEodOpen(true)}
          className="flex items-center gap-2 bg-gray-900 hover:bg-gray-800 text-white px-5 py-2.5 rounded-xl font-semibold text-sm transition shadow-sm"
        >
          🌙 End of Day Report
        </button>
      </div>

      <LicenseCard expiresAt={licenseExpiresAt} activatedAt={licenseActivatedAt} />

      {/* Today's stats */}
      <div className="mb-2">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3">
          📅 Today — {todayLabel}
        </p>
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

      {/* End of Day Modal */}
      {eodOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setEodOpen(false)}>
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
            {/* Modal header */}
            <div className="bg-gray-900 text-white rounded-t-2xl px-6 py-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-gray-400 uppercase tracking-widest mb-1">End of Day Report</p>
                  <h2 className="text-xl font-extrabold">{store?.name}</h2>
                  <p className="text-gray-300 text-sm mt-0.5">{todayLabel}</p>
                </div>
                <button onClick={() => setEodOpen(false)} className="text-gray-400 hover:text-white text-2xl font-bold leading-none">✕</button>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* Summary cards */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-green-50 rounded-2xl p-4 text-center">
                  <p className="text-xs font-semibold text-green-600 uppercase tracking-wide">Revenue</p>
                  <p className="text-2xl font-extrabold text-green-800 mt-1">${todayRevenue.toFixed(2)}</p>
                  <p className="text-xs text-green-600 mt-0.5">from delivered orders</p>
                </div>
                <div className="bg-blue-50 rounded-2xl p-4 text-center">
                  <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide">Orders</p>
                  <p className="text-2xl font-extrabold text-blue-800 mt-1">{todayOrders.length}</p>
                  <p className="text-xs text-blue-600 mt-0.5">placed today</p>
                </div>
                <div className="bg-purple-50 rounded-2xl p-4 text-center">
                  <p className="text-xs font-semibold text-purple-600 uppercase tracking-wide">Delivered</p>
                  <p className="text-2xl font-extrabold text-purple-800 mt-1">{todayDelivered}</p>
                  <p className="text-xs text-purple-600 mt-0.5">completed</p>
                </div>
              </div>

              {/* Status breakdown */}
              {todayOrders.length > 0 && (() => {
                const groups: Record<string, number> = {};
                todayOrders.forEach(o => { groups[o.status] = (groups[o.status] ?? 0) + 1; });
                return (
                  <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-2">Order Breakdown</p>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(groups).map(([st, cnt]) => (
                        <span key={st} className={`px-3 py-1.5 rounded-full text-xs font-bold ${STATUS_COLOR[st as keyof typeof STATUS_COLOR] ?? 'bg-gray-100 text-gray-600'}`}>
                          {ORDER_STATUS_LABEL[st as keyof typeof ORDER_STATUS_LABEL] ?? st}: {cnt}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Orders list */}
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3">Today's Orders</p>
                {todayOrders.length === 0 ? (
                  <div className="bg-gray-50 rounded-2xl p-8 text-center text-gray-400">
                    <p className="text-3xl mb-2">🛒</p>
                    <p className="font-semibold">No orders today yet</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {todayOrders.map((order, i) => (
                      <div key={order.id} className="flex items-center justify-between bg-gray-50 rounded-xl px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-gray-400 font-bold w-5 text-center">{i + 1}</span>
                          <div>
                            <p className="font-semibold text-gray-900 text-sm">{order.customer_name ?? 'Guest'}</p>
                            <p className="text-xs text-gray-400">
                              {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              {order.customer_phone ? ` · ${order.customer_phone}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${STATUS_COLOR[order.status]}`}>
                            {ORDER_STATUS_LABEL[order.status]}
                          </span>
                          <span className="font-extrabold text-gray-900 text-sm">${Number(order.total).toFixed(2)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer total */}
              <div className="border-t border-gray-100 pt-4 flex items-center justify-between">
                <span className="text-sm text-gray-500">Total revenue today</span>
                <span className="text-2xl font-extrabold text-gray-900">${todayRevenue.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
