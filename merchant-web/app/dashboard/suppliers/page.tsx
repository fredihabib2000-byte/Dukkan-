'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/hooks/useStore';
import { Supplier } from '@/lib/types';

const empty = { name: '', phone: '', email: '', notes: '' };

export default function SuppliersPage() {
  const { store } = useStore();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);

  const fetch = async () => {
    if (!store) return;
    const { data } = await supabase.from('suppliers').select('*').eq('store_id', store.id).order('name');
    setSuppliers((data ?? []) as Supplier[]);
    setLoading(false);
  };

  useEffect(() => { fetch(); }, [store]);

  const openAdd = () => { setEditing(null); setForm(empty); setModalOpen(true); };
  const openEdit = (s: Supplier) => { setEditing(s); setForm({ name: s.name, phone: s.phone ?? '', email: s.email ?? '', notes: s.notes ?? '' }); setModalOpen(true); };
  const close = () => { setModalOpen(false); setEditing(null); };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store || !form.name.trim()) return;
    setSaving(true);
    const payload = { name: form.name.trim(), phone: form.phone || null, email: form.email || null, notes: form.notes || null };
    if (editing) {
      await supabase.from('suppliers').update(payload).eq('id', editing.id);
    } else {
      await supabase.from('suppliers').insert({ ...payload, store_id: store.id });
    }
    await fetch();
    setSaving(false);
    close();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this supplier? Products using it will keep their supplier name as text.')) return;
    await supabase.from('suppliers').delete().eq('id', id);
    setSuppliers(prev => prev.filter(s => s.id !== id));
  };

  const inp = 'w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-gray-50';

  return (
    <div className="p-8 max-w-3xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Suppliers</h1>
          <p className="text-sm text-gray-400 mt-0.5">{suppliers.length} supplier{suppliers.length !== 1 ? 's' : ''}</p>
        </div>
        <button onClick={openAdd}
          className="bg-brand-600 text-white px-5 py-2.5 rounded-xl font-semibold hover:bg-brand-700 transition text-sm">
          + Add Supplier
        </button>
      </div>

      {loading ? (
        <div className="text-gray-400 text-center py-16">Loading…</div>
      ) : suppliers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-16 text-center">
          <p className="text-4xl mb-3">🏭</p>
          <p className="text-gray-500 font-semibold">No suppliers yet</p>
          <p className="text-gray-400 text-sm mt-1">Add your first supplier to organize products by vendor.</p>
          <button onClick={openAdd} className="mt-4 bg-brand-600 text-white px-5 py-2 rounded-xl text-sm font-semibold hover:bg-brand-700 transition">
            + Add Supplier
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs text-gray-500 uppercase font-semibold tracking-wide">
              <tr>
                <th className="px-6 py-3 text-left">Supplier</th>
                <th className="px-6 py-3 text-left">Phone</th>
                <th className="px-6 py-3 text-left">Email</th>
                <th className="px-6 py-3 text-left">Notes</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {suppliers.map(s => (
                <tr key={s.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 font-extrabold text-sm flex items-center justify-center flex-shrink-0">
                        {s.name[0]?.toUpperCase()}
                      </div>
                      <span className="font-semibold text-gray-900">{s.name}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-gray-500">{s.phone ?? '—'}</td>
                  <td className="px-6 py-4 text-gray-500">{s.email ?? '—'}</td>
                  <td className="px-6 py-4 text-gray-400 text-xs max-w-xs truncate">{s.notes ?? '—'}</td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => openEdit(s)} className="text-brand-600 hover:underline font-semibold text-xs">Edit</button>
                      <button onClick={() => handleDelete(s.id)} className="text-red-400 hover:text-red-600 font-semibold text-xs">Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="font-extrabold text-lg text-gray-900">{editing ? 'Edit Supplier' : 'Add Supplier'}</h2>
              <button onClick={close} className="text-gray-400 hover:text-gray-600 text-xl font-bold">✕</button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Name *</label>
                <input required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  className={inp} placeholder="e.g. Nestlé, Local Market…" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Phone</label>
                  <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                    className={inp} placeholder="+961 xx xxx xxx" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Email</label>
                  <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                    className={inp} placeholder="supplier@email.com" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Notes</label>
                <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  className={`${inp} h-20 resize-none`} placeholder="Payment terms, delivery schedule…" />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={close}
                  className="flex-1 border border-gray-200 rounded-xl py-3 text-sm font-semibold text-gray-600 hover:bg-gray-50">
                  Cancel
                </button>
                <button type="submit" disabled={saving}
                  className="flex-1 bg-brand-600 text-white rounded-xl py-3 text-sm font-bold hover:bg-brand-700 disabled:opacity-50">
                  {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
