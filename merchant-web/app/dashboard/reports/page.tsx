'use client';
import { useEffect, useState, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/hooks/useStore';

type CustomerRow = {
  user_id: string | null;
  customer_name: string;
  customer_phone: string;
  order_count: number;
  total_spent: number;
  last_order_at: string;
  points_balance: number;
};

type SortKey = 'total_spent' | 'order_count' | 'points_balance' | 'last_order_at';
type Period = 'all' | 'month' | 'week' | 'today' | 'custom';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'all',    label: 'All Time' },
  { key: 'month',  label: 'This Month' },
  { key: 'week',   label: 'This Week' },
  { key: 'today',  label: 'Today' },
  { key: 'custom', label: 'Custom Range' },
];

function toISO(dateStr: string, end = false): string {
  const d = new Date(dateStr);
  if (end) { d.setHours(23, 59, 59, 999); }
  else { d.setHours(0, 0, 0, 0); }
  return d.toISOString();
}

function getPeriodDates(period: Period): { from?: string; to?: string } {
  if (period === 'all' || period === 'custom') return {};
  const now = new Date();
  const to = now.toISOString();
  if (period === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const end   = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return { from: start.toISOString(), to: end.toISOString() };
  }
  if (period === 'week') {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    d.setHours(0, 0, 0, 0);
    return { from: d.toISOString(), to };
  }
  if (period === 'month') {
    const from = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    return { from, to };
  }
  return {};
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function SortIcon({ k, sortKey, sortAsc }: { k: SortKey; sortKey: SortKey; sortAsc: boolean }) {
  if (sortKey !== k) return <span className="text-gray-300 ml-1">↕</span>;
  return sortAsc ? <span className="text-brand-600 ml-1">↑</span> : <span className="text-brand-600 ml-1">↓</span>;
}

function ReportsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { store, loading: storeLoading } = useStore();
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<Period>((searchParams?.get('period') as Period) ?? 'all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState(todayStr());
  const [sortKey, setSortKey] = useState<SortKey>('total_spent');
  const [sortAsc, setSortAsc] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  const fetchReport = useCallback(async () => {
    if (!store) return;
    setLoading(true);

    let from: string | undefined;
    let to: string | undefined;

    if (period === 'custom') {
      if (customFrom) from = toISO(customFrom, false);
      if (customTo)   to   = toISO(customTo, true);
    } else {
      ({ from, to } = getPeriodDates(period));
    }

    const { data, error } = await supabase.rpc('get_customer_sales_report', {
      p_store_id:  store.id,
      p_from_date: from ?? null,
      p_to_date:   to   ?? null,
    });
    if (error) {
      setFetchError(error.message);
      console.error('Reports RPC error:', error);
    } else {
      setFetchError(null);
      if (data) setRows(data as CustomerRow[]);
    }
    setLoading(false);
  }, [store, period, customFrom, customTo]);

  useEffect(() => {
    if (period !== 'custom') fetchReport();
  }, [fetchReport, period]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(a => !a);
    else { setSortKey(key); setSortAsc(false); }
  };

  const filtered = rows
    .filter(r =>
      !search ||
      r.customer_name.toLowerCase().includes(search.toLowerCase()) ||
      r.customer_phone.includes(search)
    )
    .sort((a, b) => {
      const mul = sortAsc ? 1 : -1;
      if (sortKey === 'last_order_at')
        return mul * (new Date(a.last_order_at).getTime() - new Date(b.last_order_at).getTime());
      return mul * (Number(a[sortKey]) - Number(b[sortKey]));
    });

  const totalRevenue = rows.reduce((s, r) => s + Number(r.total_spent), 0);
  const totalOrders  = rows.reduce((s, r) => s + Number(r.order_count), 0);
  const avgOrder     = rows.length ? totalRevenue / rows.length : 0;

  if (storeLoading) return (
    <div className="p-8">
      <div className="animate-pulse space-y-3">
        {[...Array(6)].map((_, i) => <div key={i} className="h-14 bg-gray-100 rounded-xl" />)}
      </div>
    </div>
  );

  return (
    <div className="p-8 max-w-5xl">
      <div className="mb-6">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-gray-900">Sales by Customer</h1>
            <p className="text-sm text-gray-500 mt-1">
              Top customers ranked by total amount spent
              {period === 'today' && (
                <span className="ml-2 bg-brand-100 text-brand-700 text-xs font-bold px-2 py-0.5 rounded-full">
                  📅 {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })}
                </span>
              )}
            </p>
          </div>
          {/* Period filter */}
          <div className="flex gap-2 flex-wrap">
            {PERIODS.map(p => (
              <button key={p.key} onClick={() => setPeriod(p.key)}
                className={`px-3 py-1.5 rounded-xl text-sm font-semibold transition ${
                  period === p.key
                    ? 'bg-brand-600 text-white'
                    : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom date range row */}
        {period === 'custom' && (
          <div className="mt-4 flex items-center gap-3 flex-wrap bg-white border border-gray-200 rounded-2xl px-5 py-4">
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">From</label>
              <input
                type="date"
                value={customFrom}
                max={customTo || todayStr()}
                onChange={e => setCustomFrom(e.target.value)}
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-500 bg-gray-50"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">To</label>
              <input
                type="date"
                value={customTo}
                min={customFrom}
                max={todayStr()}
                onChange={e => setCustomTo(e.target.value)}
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-500 bg-gray-50"
              />
            </div>
            <button
              onClick={fetchReport}
              disabled={!customFrom || !customTo}
              className="px-5 py-2 bg-brand-600 text-white rounded-xl text-sm font-semibold hover:bg-brand-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              Apply
            </button>
            {customFrom && customTo && (
              <span className="text-xs text-gray-400">
                {new Date(customFrom).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                {' → '}
                {new Date(customTo).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Customers</p>
          <p className="text-3xl font-extrabold text-gray-900 mt-1">{rows.length}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Total Orders</p>
          <p className="text-3xl font-extrabold text-gray-900 mt-1">{totalOrders}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Total Revenue</p>
          <p className="text-3xl font-extrabold text-gray-900 mt-1">${totalRevenue.toFixed(2)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Avg / Customer</p>
          <p className="text-3xl font-extrabold text-gray-900 mt-1">${avgOrder.toFixed(2)}</p>
        </div>
      </div>

      {/* Search with autocomplete */}
      <div className="mb-4 relative">
        <input
          value={search}
          onChange={e => { setSearch(e.target.value); setShowDropdown(true); }}
          onFocus={() => setShowDropdown(true)}
          onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
          placeholder="Search by name or phone…"
          className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-gray-50"
        />
        {showDropdown && search.length > 0 && filtered.length > 0 && (
          <div className="absolute z-50 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-2xl shadow-xl overflow-hidden max-h-64 overflow-y-auto">
            {filtered.slice(0, 8).map(row => {
              const fromParam = period === 'custom' && customFrom ? `&from=${toISO(customFrom, false)}` : '';
              const toParam   = period === 'custom' && customTo   ? `&to=${toISO(customTo, true)}`     : '';
              const detailUrl = `/dashboard/reports/customer?phone=${encodeURIComponent(row.customer_phone)}&name=${encodeURIComponent(row.customer_name)}${fromParam}${toParam}`;
              return (
                <button
                  key={row.customer_phone}
                  onMouseDown={() => router.push(detailUrl)}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-green-50 transition text-left"
                >
                  <div className="w-8 h-8 rounded-full bg-brand-100 text-brand-700 font-extrabold flex items-center justify-center text-sm flex-shrink-0">
                    {row.customer_name[0]?.toUpperCase() ?? '?'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate">{row.customer_name}</p>
                    <p className="text-xs text-gray-400">{row.customer_phone}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-xs font-bold text-gray-700">{row.order_count} orders</p>
                    <p className="text-xs text-green-600 font-semibold">${Number(row.total_spent).toFixed(2)}</p>
                  </div>
                </button>
              );
            })}
            {filtered.length > 8 && (
              <div className="px-4 py-2 text-xs text-gray-400 text-center border-t border-gray-100">
                +{filtered.length - 8} more — keep typing to narrow down
              </div>
            )}
          </div>
        )}
      </div>

      {fetchError && (
        <div className="mb-4 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700 font-medium">
          ⚠️ Error: {fetchError}
        </div>
      )}

      {loading ? (
        <div className="animate-pulse space-y-3">
          {[...Array(4)].map((_, i) => <div key={i} className="h-14 bg-gray-100 rounded-xl" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-12 text-center">
          <div className="text-5xl mb-3">📊</div>
          <p className="font-semibold text-gray-700">No orders yet</p>
          <p className="text-sm text-gray-400 mt-1">Customer data will appear after orders are placed.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="text-left px-5 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">#</th>
                <th className="text-left px-5 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">Customer</th>
                <th className="text-right px-5 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide cursor-pointer select-none hover:text-gray-600"
                    onClick={() => toggleSort('order_count')}>
                  Orders <SortIcon k="order_count" sortKey={sortKey} sortAsc={sortAsc} />
                </th>
                <th className="text-right px-5 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide cursor-pointer select-none hover:text-gray-600"
                    onClick={() => toggleSort('total_spent')}>
                  Total Spent <SortIcon k="total_spent" sortKey={sortKey} sortAsc={sortAsc} />
                </th>
                <th className="text-right px-5 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide cursor-pointer select-none hover:text-gray-600"
                    onClick={() => toggleSort('points_balance')}>
                  Points <SortIcon k="points_balance" sortKey={sortKey} sortAsc={sortAsc} />
                </th>
                <th className="text-right px-5 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide cursor-pointer select-none hover:text-gray-600"
                    onClick={() => toggleSort('last_order_at')}>
                  Last Order <SortIcon k="last_order_at" sortKey={sortKey} sortAsc={sortAsc} />
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, i) => {
                const fromParam = period === 'custom' && customFrom ? `&from=${toISO(customFrom, false)}` : '';
                const toParam   = period === 'custom' && customTo   ? `&to=${toISO(customTo, true)}`     : '';
                const detailUrl = `/dashboard/reports/customer?phone=${encodeURIComponent(row.customer_phone)}&name=${encodeURIComponent(row.customer_name)}${fromParam}${toParam}`;
                return (
                <tr key={row.user_id ?? row.customer_phone}
                  className="border-b border-gray-50 hover:bg-green-50 transition cursor-pointer"
                  onClick={() => router.push(detailUrl)}
                >
                  <td className="px-5 py-3.5 text-gray-400 font-medium">{i + 1}</td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-brand-100 text-brand-700 font-extrabold flex items-center justify-center text-sm flex-shrink-0">
                        {row.customer_name[0]?.toUpperCase() ?? '?'}
                      </div>
                      <div>
                        <p className="font-semibold text-gray-900">{row.customer_name}</p>
                        <p className="text-xs text-gray-400">{row.customer_phone}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold text-gray-700">{row.order_count}</td>
                  <td className="px-5 py-3.5 text-right font-bold text-gray-900">${Number(row.total_spent).toFixed(2)}</td>
                  <td className="px-5 py-3.5 text-right">
                    {Number(row.points_balance) > 0 ? (
                      <span className="text-xs font-bold text-yellow-600 bg-yellow-50 px-2 py-0.5 rounded-full">
                        ⭐ {row.points_balance}
                      </span>
                    ) : (
                      <span className="text-xs text-gray-300">—</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right text-xs text-gray-400">
                    {new Date(row.last_order_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' })}
                  </td>
                </tr>
              );
            })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense>
      <ReportsPageInner />
    </Suspense>
  );
}
