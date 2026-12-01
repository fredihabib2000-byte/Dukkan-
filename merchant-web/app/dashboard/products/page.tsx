'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/hooks/useStore';
import { Product, Category } from '@/lib/types';
import { ProductModal } from '@/components/ProductModal';

const PAGE_SIZE = 50;

export default function ProductsPage() {
  const { store } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [filterCategory, setFilterCategory] = useState('');
  const [filterSupplier, setFilterSupplier] = useState('');
  const [suppliers, setSuppliers] = useState<string[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const fetchProducts = useCallback(async (
    p = page, s = debouncedSearch, catId = filterCategory, sup = filterSupplier,
  ) => {
    if (!store) return;
    setLoading(true);
    const from = (p - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    let q = supabase.from('products')
      .select('*', { count: 'exact' })
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })
      .range(from, to);
    if (s) q = q.ilike('name', `%${s}%`);
    if (catId) q = q.eq('category_id', catId);
    if (sup) q = q.eq('supplier', sup);
    const [prodRes, catRes, supRes] = await Promise.all([
      q,
      supabase.from('categories').select('*').eq('store_id', store.id).eq('is_active', true).order('sort_order'),
      supabase.from('products').select('supplier').eq('store_id', store.id).not('supplier', 'is', null),
    ]);
    setProducts((prodRes.data ?? []) as Product[]);
    setTotalCount(prodRes.count ?? 0);
    setCategories((catRes.data ?? []) as Category[]);
    const supList = (supRes.data ?? []).map((r: any) => r.supplier as string).filter(Boolean);
    const uniqueSuppliers = Array.from(new Set(supList)).sort();
    setSuppliers(uniqueSuppliers);
    setLoading(false);
  }, [store, page, debouncedSearch, filterCategory, filterSupplier]);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [search]);

  const handleSave = async (data: Partial<Product>) => {
    if (!store) return;
    if (editing) {
      await supabase.from('products').update(data).eq('id', editing.id);
    } else {
      await supabase.from('products').insert({ ...data, store_id: store.id });
    }
    fetchProducts(page, debouncedSearch, filterCategory, filterSupplier);
    setModalOpen(false);
    setEditing(null);
  };

  const toggleAvailable = async (product: Product) => {
    await supabase.from('products').update({ is_available: !product.is_available }).eq('id', product.id);
    setProducts(prev => prev.map(p => p.id === product.id ? { ...p, is_available: !p.is_available } : p));
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this product?')) return;
    await supabase.from('products').delete().eq('id', id);
    fetchProducts(page, debouncedSearch, filterCategory, filterSupplier);
  };

  const [stockEdit, setStockEdit] = useState<{ id: string; value: string } | null>(null);
  const [bulkLoading, setBulkLoading] = useState(false);

  const startStockEdit = (product: Product) => {
    setStockEdit({ id: product.id, value: product.stock_quantity?.toString() ?? '0' });
  };

  const saveStock = async (product: Product) => {
    if (!stockEdit || stockEdit.id !== product.id) return;
    const qty = parseInt(stockEdit.value) || 0;
    await supabase.from('products').update({ track_inventory: true, stock_quantity: qty }).eq('id', product.id);
    setProducts(prev => prev.map(p => p.id === product.id ? { ...p, track_inventory: true, stock_quantity: qty } : p));
    setStockEdit(null);
  };

  const enableTrackingForAll = async () => {
    if (!store) return;
    if (!confirm(`Enable stock tracking for ALL ${totalCount} products? You can then set quantities inline in the table.`)) return;
    setBulkLoading(true);
    await supabase.from('products')
      .update({ track_inventory: true, stock_quantity: 0 })
      .eq('store_id', store.id)
      .eq('track_inventory', false);
    fetchProducts(page, debouncedSearch, filterCategory, filterSupplier);
    setBulkLoading(false);
  };

  const resetFilters = () => { setFilterCategory(''); setFilterSupplier(''); setPage(1); };
  const hasFilters = !!(filterCategory || filterSupplier);
  const catName = (id: string | null) => categories.find(c => c.id === id)?.name ?? '—';

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-extrabold text-gray-900">Products</h1>
        <div className="flex items-center gap-3">
          <button onClick={enableTrackingForAll} disabled={bulkLoading}
            className="border border-gray-200 bg-white text-gray-700 px-4 py-2.5 rounded-xl font-semibold hover:bg-gray-50 transition text-sm disabled:opacity-50"
          >
            {bulkLoading ? '…' : '📦 Enable tracking for all'}
          </button>
          <button onClick={() => { setEditing(null); setModalOpen(true); }}
            className="bg-brand-600 text-white px-5 py-2.5 rounded-xl font-semibold hover:bg-brand-700 transition text-sm"
          >
            + Add Product
          </button>
        </div>
      </div>

      {/* Search + Filters */}
      <div className="flex gap-3 mb-6 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">🔍</span>
          <input
            className="w-full border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white"
            placeholder="Search products…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select
          value={filterCategory}
          onChange={e => { setFilterCategory(e.target.value); setPage(1); }}
          className="border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500 text-gray-700"
        >
          <option value="">All categories</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select
          value={filterSupplier}
          onChange={e => { setFilterSupplier(e.target.value); setPage(1); }}
          className="border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500 text-gray-700"
        >
          <option value="">All suppliers</option>
          {suppliers.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        {hasFilters && (
          <button onClick={resetFilters}
            className="px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-500 hover:bg-gray-50 transition">
            ✕ Clear filters
          </button>
        )}
      </div>

      {loading ? (
        <div className="text-gray-400 text-center py-16">Loading…</div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          {products.length === 0 ? (
            <div className="p-16 text-center text-gray-400">No products yet. Add your first one!</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500 uppercase font-semibold tracking-wide">
                <tr>
                  <th className="px-6 py-3 text-left">Product</th>
                  <th className="px-6 py-3 text-left">Category</th>
                  <th className="px-6 py-3 text-left">Supplier</th>
                  <th className="px-6 py-3 text-right">Price</th>
                  <th className="px-6 py-3 text-center">Discount</th>
                  <th className="px-6 py-3 text-center">Stock</th>
                  <th className="px-6 py-3 text-center">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {products.map(product => (
                  <tr key={product.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {product.images?.[0] ? (
                          <img src={product.images[0]} alt="" className="w-10 h-10 rounded-lg object-cover flex-shrink-0 border border-gray-100" />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300 flex-shrink-0 text-lg">🖼️</div>
                        )}
                        <div>
                          <div className="font-semibold text-gray-900">{product.name}</div>
                          <div className="text-xs text-gray-400">{product.unit}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-gray-500">{catName(product.category_id)}</td>
                    <td className="px-6 py-4 text-gray-400 text-xs">{product.supplier ?? '—'}</td>
                    <td className="px-6 py-4 text-right">
                      <div className="font-bold">${Number(product.price).toFixed(2)}</div>
                      {product.compare_at_price && (
                        <div className="text-xs text-gray-400 line-through">${Number(product.compare_at_price).toFixed(2)}</div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center">
                      {product.discount_percent ? (
                        <span className="bg-red-100 text-red-700 text-xs font-bold px-2 py-1 rounded-full">{product.discount_percent}% OFF</span>
                      ) : product.has_free_gift ? (
                        <span className="bg-green-100 text-green-700 text-xs font-bold px-2 py-1 rounded-full">🎁 Gift</span>
                      ) : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-6 py-4 text-center">
                      {stockEdit?.id === product.id && stockEdit ? (
                        <input
                          type="number" min="0" autoFocus
                          value={stockEdit.value}
                          onChange={e => setStockEdit({ id: product.id, value: e.target.value })}
                          onBlur={() => saveStock(product)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') saveStock(product);
                            if (e.key === 'Escape') setStockEdit(null);
                          }}
                          className="w-20 border border-brand-400 rounded-lg px-2 py-1 text-sm text-center focus:outline-none focus:ring-2 focus:ring-brand-500"
                        />
                      ) : !product.track_inventory ? (
                        <button onClick={() => startStockEdit(product)}
                          className="text-gray-300 text-xs hover:text-brand-500 hover:underline transition" title="Click to set stock">
                          + Set stock
                        </button>
                      ) : product.stock_quantity === 0 ? (
                        <button onClick={() => startStockEdit(product)}
                          className="bg-red-100 text-red-700 text-xs font-bold px-2 py-1 rounded-full hover:bg-red-200 transition">
                          Out of Stock
                        </button>
                      ) : product.stock_quantity != null && product.stock_quantity <= 10 ? (
                        <button onClick={() => startStockEdit(product)}
                          className="bg-orange-100 text-orange-700 text-xs font-bold px-2 py-1 rounded-full hover:bg-orange-200 transition">
                          {product.stock_quantity} left
                        </button>
                      ) : product.stock_quantity != null ? (
                        <button onClick={() => startStockEdit(product)}
                          className="bg-green-100 text-green-700 text-xs font-bold px-2 py-1 rounded-full hover:bg-green-200 transition">
                          {product.stock_quantity} in stock
                        </button>
                      ) : (
                        <button onClick={() => startStockEdit(product)}
                          className="text-gray-300 text-xs hover:text-brand-500 hover:underline transition">
                          + Set stock
                        </button>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center">
                      <button onClick={() => toggleAvailable(product)}
                        className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                          product.is_available
                            ? 'bg-green-100 text-green-700 hover:bg-green-200'
                            : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                        }`}
                      >
                        {product.is_available ? '● Active' : '○ Hidden'}
                      </button>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button onClick={() => { setEditing(product); setModalOpen(true); }}
                          className="text-brand-600 hover:underline font-semibold text-xs"
                        >
                          Edit
                        </button>
                        <button onClick={() => handleDelete(product.id)}
                          className="text-red-400 hover:text-red-600 font-semibold text-xs"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Pagination */}
      {totalCount > PAGE_SIZE && (
        <div className="flex items-center justify-between mt-4 px-2">
          <p className="text-sm text-gray-500">
            Showing {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, totalCount)} of <span className="font-semibold text-gray-800">{totalCount.toLocaleString()}</span> products
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1.5 rounded-lg border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              ← Prev
            </button>
            <span className="text-sm font-semibold text-gray-700 px-2">
              {page} / {totalPages}
            </span>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="px-3 py-1.5 rounded-lg border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Next →
            </button>
          </div>
        </div>
      )}

      {modalOpen && store && (
        <ProductModal
          product={editing}
          categories={categories}
          onSave={handleSave}
          onClose={() => { setModalOpen(false); setEditing(null); }}
          storeId={store.id}
        />
      )}
    </div>
  );
}
