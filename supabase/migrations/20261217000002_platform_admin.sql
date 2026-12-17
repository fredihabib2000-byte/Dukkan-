-- =============================================================================
-- DRAFT — written without the real schema.
-- Run `supabase db pull` and check every function name/signature below before
-- applying. Apply together with the merchant-web change that calls
-- public.is_platform_admin(): until this exists, nobody can open /admin.
-- =============================================================================
--
-- Replaces the hard-coded admin e-mail in merchant-web with a table that only
-- the database (service role / SQL editor) can write.

create table if not exists public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- RLS on with NO policies: anon/authenticated can neither read nor write it.
-- Only SECURITY DEFINER functions (below) and the service role can see it.
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

create or replace function public.is_platform_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins pa where pa.user_id = auth.uid()
  );
$$;

revoke all on function public.is_platform_admin() from public;
grant execute on function public.is_platform_admin() to authenticated;

-- Add an admin (run once in the SQL editor, with the real address):
-- insert into public.platform_admins (user_id)
--   select id from auth.users where email = 'you@example.com'
--   on conflict do nothing;

-- -----------------------------------------------------------------------------
-- REQUIRED FOLLOW-UP: the client check is only a UI redirect. The real gate
-- must be inside every admin RPC. Their bodies are not in this repo, so add
-- this as the FIRST statement of each (plpgsql) function:
--
--   if not public.is_platform_admin() then
--     raise exception 'not allowed';
--   end if;
--
-- Admin RPCs called by merchant-web (app/admin/page.tsx, app/dashboard/admin/page.tsx):
--   public.generate_license_code(p_hint text)
--   public.list_customers()
--   public.list_license_codes()
--   public.unsuspend_license(p_user_id uuid)
--   public.suspend_license(p_user_id uuid)
--   public.admin_add_store_staff(...)
-- If any of them currently checks auth.jwt()->>'email' against a fixed address,
-- replace that check with the one above.
--
-- Example shape (adapt to the real signature / return type):
--
-- create or replace function public.list_license_codes()
-- returns setof public.license_codes
-- language plpgsql security definer set search_path = ''
-- as $$
-- begin
--   if not public.is_platform_admin() then
--     raise exception 'not allowed';
--   end if;
--   return query select * from public.license_codes order by created_at desc;
-- end;
-- $$;
-- -----------------------------------------------------------------------------
