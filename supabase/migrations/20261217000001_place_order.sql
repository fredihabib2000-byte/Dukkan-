-- =============================================================================
-- DRAFT — written without the real schema.
--
-- The database schema is not in this repo. Every table, column and RPC name
-- below was inferred from how customer-app / merchant-web use them.
-- Before applying:
--   1. run `supabase db pull` and check every table/column/RPC name and type
--      used here against the real schema (search for "ASSUMPTION");
--   2. apply on a branch / staging project first and place a test order.
--
-- NOTHING WORKS UNTIL THIS IS APPLIED: the updated customer app calls
-- public.place_order() and no longer inserts into orders / order_items itself.
-- =============================================================================
--
-- place_order: places an order in ONE transaction.
--   * prices, names and images come from public.products, never from the phone;
--   * delivery fee comes from public.stores (incl. free_delivery_above);
--   * points (redeem_points_discount) and voucher (apply_voucher) are applied
--     and consumed inside the same transaction, with the real order id;
--   * user_id is auth.uid(), set server side;
--   * p_client_ref makes retries idempotent (same ref -> same order returned).
--
-- Guests: the current checkout lets signed-out users order (user_id was
-- `user?.id ?? null`), so guest orders stay possible here with user_id = null.
-- Points and vouchers require a signed-in user.
-- =============================================================================

-- ASSUMPTION: public.orders has no client_ref column yet.
alter table public.orders add column if not exists client_ref uuid unique;

create or replace function public.place_order(
  p_store_id         uuid,
  p_items            jsonb,            -- [{ "product_id": uuid, "quantity": int }]
  p_customer_name    text,
  p_customer_phone   text,
  p_delivery_address text,
  p_delivery_lat     double precision,
  p_delivery_lng     double precision,
  p_notes            text,
  p_payment_method   text,
  p_voucher_code     text    default null,
  p_redeem_points    boolean default false,
  p_client_ref       uuid    default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid              uuid := auth.uid();
  v_existing         record;
  v_store            record;
  v_item             jsonb;
  v_product          record;
  v_qty              integer;
  v_subtotal         numeric := 0;
  v_delivery_fee     numeric := 0;
  v_points_discount  numeric := 0;
  v_voucher_discount numeric := 0;
  v_total            numeric;
  v_order_id         uuid := gen_random_uuid();
  v_res              jsonb;
  v_lines            jsonb := '[]'::jsonb;
begin
  if p_client_ref is null then
    raise exception 'client_ref is required';
  end if;

  -- Idempotency: a retry of the same checkout attempt returns the first order.
  select o.id, o.total into v_existing
    from public.orders o
   where o.client_ref = p_client_ref
     and o.user_id is not distinct from v_uid;
  if found then
    return jsonb_build_object('order_id', v_existing.id, 'total', v_existing.total, 'existing', true);
  end if;

  if (p_redeem_points or coalesce(trim(p_voucher_code), '') <> '') and v_uid is null then
    raise exception 'Sign in to use points or vouchers';
  end if;

  if coalesce(trim(p_customer_name), '') = ''
     or coalesce(trim(p_customer_phone), '') = ''
     or coalesce(trim(p_delivery_address), '') = '' then
    raise exception 'Name, phone and delivery address are required';
  end if;

  if p_payment_method not in ('cash', 'wish') then   -- ASSUMPTION: only these two values exist
    raise exception 'Invalid payment method';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;

  -- ASSUMPTION: stores(id, delivery_fee, free_delivery_above, is_active).
  -- is_active comes from merchant-web/lib/types.ts.
  select s.id, s.delivery_fee, s.free_delivery_above, s.is_active
    into v_store
    from public.stores s
   where s.id = p_store_id;
  if not found or v_store.is_active is false then
    raise exception 'Store not available';
  end if;

  -- Price every line from products. Lock the rows so stock checks hold
  -- for the length of this transaction.
  -- ASSUMPTION: products(id, store_id, name, price numeric, images text[] (if it is
  --             jsonb use images->>0), is_available, track_inventory, stock_quantity),
  --             as read by the customer app (lib/types.ts).
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty < 1 then
      raise exception 'Invalid quantity';
    end if;
  end loop;

  -- Same product twice in the payload is merged so the stock check sees the sum.
  for v_item in
    select jsonb_build_object('product_id', e->>'product_id', 'quantity', sum((e->>'quantity')::integer))
      from jsonb_array_elements(p_items) e
     group by e->>'product_id'
  loop
    v_qty := (v_item->>'quantity')::integer;

    select p.id, p.name, p.price, p.images, p.track_inventory, p.stock_quantity
      into v_product
      from public.products p
     where p.id = (v_item->>'product_id')::uuid
       and p.store_id = p_store_id
       and p.is_available = true
       for update;
    if not found then
      raise exception 'A product in your cart is no longer available';
    end if;

    if v_product.track_inventory and v_product.stock_quantity is not null
       and v_qty > v_product.stock_quantity then
      raise exception 'Not enough stock for %', v_product.name;
    end if;

    v_subtotal := v_subtotal + v_product.price * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'product_id',    v_product.id,
      'product_name',  v_product.name,
      'product_image', v_product.images[1],
      'unit_price',    v_product.price,
      'quantity',      v_qty,
      'total',         v_product.price * v_qty
    );
  end loop;

  -- TODO(optional): stores.min_order_amount exists but the app never enforced it.
  -- if v_subtotal < coalesce(v_store.min_order_amount, 0) then raise exception 'Below minimum order'; end if;

  v_delivery_fee := coalesce(v_store.delivery_fee, 0);
  if v_store.free_delivery_above is not null and v_subtotal >= v_store.free_delivery_above then
    v_delivery_fee := 0;
  end if;

  -- Insert the order first (with provisional totals) so apply_voucher can be
  -- given the real order id, then fix the totals below.
  -- ASSUMPTION: orders columns as written by the old checkout.tsx insert.
  begin
  insert into public.orders (
    id, store_id, user_id, customer_name, customer_phone,
    subtotal, delivery_fee, discount_amount, total,
    notes, delivery_address, delivery_lat, delivery_lng,
    payment_method, status, client_ref
  ) values (
    v_order_id, p_store_id, v_uid, trim(p_customer_name), trim(p_customer_phone),
    round(v_subtotal, 2), v_delivery_fee, 0, round(v_subtotal + v_delivery_fee, 2),
    nullif(trim(coalesce(p_notes, '')), ''), trim(p_delivery_address), p_delivery_lat, p_delivery_lng,
    p_payment_method, 'pending', p_client_ref
  );
  exception when unique_violation then
    -- A concurrent retry with the same client_ref won the race: return its order.
    select o.id, o.total into v_existing
      from public.orders o
     where o.client_ref = p_client_ref
       and o.user_id is not distinct from v_uid;
    if found then
      return jsonb_build_object('order_id', v_existing.id, 'total', v_existing.total, 'existing', true);
    end if;
    raise;
  end;

  insert into public.order_items (order_id, product_id, product_name, product_image, unit_price, quantity, total)
  select v_order_id,
         (l->>'product_id')::uuid,
         l->>'product_name',
         l->>'product_image',
         (l->>'unit_price')::numeric,
         (l->>'quantity')::integer,
         (l->>'total')::numeric
    from jsonb_array_elements(v_lines) l;
  -- NOTE: stock is checked above but NOT decremented here. If stock is not
  -- already decremented by a trigger on order_items/orders, add it here.

  -- Points. ASSUMPTION: redeem_points_discount(p_store_id uuid) uses auth.uid(),
  -- deducts the points itself and returns json/jsonb {success, discount_percent}.
  -- Because we are in the same transaction, a later failure rolls the deduction back.
  if p_redeem_points then
    v_res := public.redeem_points_discount(p_store_id)::jsonb;
    if coalesce((v_res->>'success')::boolean, false) is not true then
      raise exception '%', coalesce(v_res->>'error', 'Could not redeem points');
    end if;
    v_points_discount := round(v_subtotal * (v_res->>'discount_percent')::numeric / 100, 2);
  end if;

  -- Voucher. ASSUMPTION: apply_voucher(p_code text, p_store_id uuid, p_order_id uuid)
  -- uses auth.uid(), marks the voucher used when p_order_id is not null and returns
  -- json/jsonb {success, discount_percent, error}.
  if coalesce(trim(p_voucher_code), '') <> '' then
    v_res := public.apply_voucher(trim(p_voucher_code), p_store_id, v_order_id)::jsonb;
    if coalesce((v_res->>'success')::boolean, false) is not true then
      raise exception '%', coalesce(v_res->>'error', 'Invalid voucher code');
    end if;
    v_voucher_discount := round(v_subtotal * (v_res->>'discount_percent')::numeric / 100, 2);
  end if;

  v_total := greatest(round(v_subtotal + v_delivery_fee - v_points_discount - v_voucher_discount, 2), 0);

  update public.orders
     set discount_amount = v_points_discount + v_voucher_discount,
         total           = v_total
   where id = v_order_id;

  return jsonb_build_object(
    'order_id',         v_order_id,
    'subtotal',         round(v_subtotal, 2),
    'delivery_fee',     v_delivery_fee,
    'points_discount',  v_points_discount,
    'voucher_discount', v_voucher_discount,
    'total',            v_total,
    'existing',         false
  );
end;
$$;

revoke all on function public.place_order(uuid, jsonb, text, text, text, double precision, double precision, text, text, text, boolean, uuid) from public;
-- anon is granted because guest checkout is allowed today. Remove anon to require sign-in.
grant execute on function public.place_order(uuid, jsonb, text, text, text, double precision, double precision, text, text, text, boolean, uuid) to anon, authenticated;

-- Orders may now only be created through place_order().
-- ALSO drop any RLS INSERT policies on public.orders and public.order_items
-- (check with: select * from pg_policies where tablename in ('orders','order_items');)
-- — the revoke below blocks the API either way, but stale policies are misleading.
-- merchant-web does not insert orders (it only updates status), so this does not affect it.
revoke insert on public.orders      from anon, authenticated;
revoke insert on public.order_items from anon, authenticated;
