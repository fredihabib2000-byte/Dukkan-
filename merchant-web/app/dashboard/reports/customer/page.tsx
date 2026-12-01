'use client';
import { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/hooks/useStore';

type OrderItem = {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
};

type Order = {
  id: string;
  created_at: string;
  status: string;
  total: number;
  discount_amount: number;
  delivery_fee: number;
  delivery_address: string | null;
  notes: string | null;
  order_items: OrderItem[];
};

const STATUS_COLOR: Record<string, string> = {
  pending:    'bg-yellow-100 text-yellow-700',
  confirmed:  'bg-blue-100 text-blue-700',
  preparing:  'bg-purple-100 text-purple-700',
  delivering: 'bg-orange-100 text-orange-700',
  delivered:  'bg-green-100 text-green-700',
  cancelled:  'bg-red-100 text-red-700',
};

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending', confirmed: 'Confirmed', preparing: 'Preparing',
  delivering: 'Delivering', delivered: 'Delivered', cancelled: 'Cancelled',
};

export default function CustomerDetailPage() {
  const params = useSearchParams();
  const router = useRouter();
  const { store } = useStore();

  const phone    = params?.get('phone') ?? '';
  const name     = params?.get('name') ?? phone;
  const fromDate = params?.get('from') ?? '';
  const toDate   = params?.get('to') ?? '';

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const fetchOrders = useCallback(async () => {
    if (!store || !phone) return;
    setLoading(true);

    let q = supabase
      .from('orders')
      .select('id, created_at, status, total, discount_amount, delivery_fee, delivery_address, notes, order_items(id, product_name, quantity, unit_price, total_price)')
      .eq('store_id', store.id)
      .eq('customer_phone', phone)
      .order('created_at', { ascending: false });

    if (fromDate) q = q.gte('created_at', fromDate);
    if (toDate)   q = q.lte('created_at', toDate);

    const { data } = await q;
    if (data) setOrders(data as any);
    setLoading(false);
  }, [store, phone, fromDate, toDate]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  const toggle = (id: string) => setExpanded(p => ({ ...p, [id]: !p[id] }));

  const totalSpent    = orders.filter(o => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0);
  const cancelledCount = orders.filter(o => o.status === 'cancelled').length;

  return (
    <div className="p-8 max-w-4xl">
      {/* Back */}
      <button onClick={() => router.back()}
        className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-800 mb-6 transition">
        ← Back to Reports
      </button>

      {/* Customer header */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 mb-6 flex items-center gap-5">
        <div className="w-14 h-14 rounded-full bg-brand-100 text-brand-700 font-extrabold text-xl flex items-center justify-center flex-shrink-0">
          {name[0]?.toUpperCase() ?? '?'}
        </div>
        <div className="flex-1">
          <h1 className="text-xl font-extrabold text-gray-900">{name}</h1>
          <p className="text-sm text-gray-400 mt-0.5">{phone}</p>
        </div>
        <div className="flex gap-6 text-center">
          <div>
            <p className="text-2xl font-extrabold text-gray-900">{orders.filter(o => o.status !== 'cancelled').length}</p>
            <p className="text-xs text-gray-400 mt-0.5">Orders</p>
          </div>
          <div>
            <p className="text-2xl font-extrabold text-gray-900">${totalSpent.toFixed(2)}</p>
            <p className="text-xs text-gray-400 mt-0.5">Total Spent</p>
          </div>
          {cancelledCount > 0 && (
            <div>
              <p className="text-2xl font-extrabold text-red-500">{cancelledCount}</p>
              <p className="text-xs text-gray-400 mt-0.5">Cancelled</p>
            </div>
          )}
        </div>
      </div>

      {/* Orders list */}
      {loading ? (
        <div className="space-y-3">
          {[1,2,3].map(i => <div key={i} className="h-20 bg-gray-100 rounded-2xl animate-pulse" />)}
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center">
          <p className="text-gray-400">No orders found for this period</p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order, i) => {
            const isOpen = expanded[order.id];
            const d = new Date(order.created_at);
            const dateStr = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
            const timeStr = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
            const isCancelled = order.status === 'cancelled';

            return (
              <div key={order.id} className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${isCancelled ? 'border-red-100' : 'border-gray-100'}`}>
                {/* Order header row */}
                <button
                  onClick={() => toggle(order.id)}
                  className="w-full flex items-center gap-4 px-5 py-4 hover:bg-gray-50 transition text-left"
                >
                  <span className="text-sm font-bold text-gray-400 w-6">{i + 1}</span>
                  <div className="flex-1">
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold text-gray-900">{dateStr}</span>
                      <span className="text-xs text-gray-400">{timeStr}</span>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLOR[order.status] ?? 'bg-gray-100 text-gray-600'}`}>
                        {STATUS_LABEL[order.status] ?? order.status}
                      </span>
                    </div>
                    {order.delivery_address && (
                      <p className="text-xs text-gray-400 mt-0.5 truncate">📍 {order.delivery_address}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className={`text-base font-extrabold ${isCancelled ? 'text-red-400 line-through' : 'text-gray-900'}`}>
                      ${order.total.toFixed(2)}
                    </p>
                    <p className="text-xs text-gray-400">{order.order_items?.length ?? 0} item{order.order_items?.length !== 1 ? 's' : ''}</p>
                  </div>
                  <span className={`text-gray-400 ml-2 transition-transform ${isOpen ? 'rotate-180' : ''}`}>▾</span>
                </button>

                {/* Expanded items */}
                {isOpen && (
                  <div className="border-t border-gray-100 px-5 pb-4 pt-3 bg-gray-50">
                    {/* Items table */}
                    <table className="w-full text-sm mb-3">
                      <thead>
                        <tr className="text-xs text-gray-400 uppercase tracking-wide">
                          <th className="text-left pb-2">Item</th>
                          <th className="text-center pb-2">Qty</th>
                          <th className="text-right pb-2">Unit</th>
                          <th className="text-right pb-2">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {order.order_items?.map(item => (
                          <tr key={item.id}>
                            <td className="py-2 font-medium text-gray-800">{item.product_name}</td>
                            <td className="py-2 text-center text-gray-600">×{item.quantity}</td>
                            <td className="py-2 text-right text-gray-600">${item.unit_price.toFixed(2)}</td>
                            <td className="py-2 text-right font-bold text-gray-900">${item.total_price.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {/* Order summary */}
                    <div className="border-t border-gray-200 pt-3 space-y-1">
                      {order.delivery_fee > 0 && (
                        <div className="flex justify-between text-xs text-gray-500">
                          <span>Delivery fee</span><span>+${order.delivery_fee.toFixed(2)}</span>
                        </div>
                      )}
                      {order.discount_amount > 0 && (
                        <div className="flex justify-between text-xs text-green-600 font-medium">
                          <span>Discount / Voucher</span><span>-${order.discount_amount.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm font-extrabold text-gray-900 pt-1">
                        <span>Total</span><span>${order.total.toFixed(2)}</span>
                      </div>
                    </div>

                    {/* Notes */}
                    {order.notes && (
                      <div className="mt-3 bg-yellow-50 border border-yellow-100 rounded-xl px-3 py-2 text-xs text-yellow-800">
                        📝 {order.notes}
                      </div>
                    )}

                    {/* Cancelled warning */}
                    {isCancelled && (
                      <div className="mt-3 bg-red-50 border border-red-100 rounded-xl px-3 py-2 text-xs text-red-700 font-medium">
                        ⚠️ This order was cancelled
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
