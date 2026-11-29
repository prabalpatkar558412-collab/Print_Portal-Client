-- AS TECHNOLOGY: initial schema. Apply to a new Supabase project with migrations.
-- No production credentials, official records or auth accounts are seeded here.
begin;

create table public.profiles (
  id uuid primary key references auth.users(id),
  full_name text not null check (char_length(full_name) between 2 and 100),
  shop_name text not null default '' check (char_length(shop_name) <= 150),
  email text not null unique, mobile text not null default '', state text not null default '',
  district text not null default '', pin_code text not null default '',
  role text not null default 'retailer' check (role in ('retailer','distributor','admin')),
  status text not null default 'pending' check (status in ('active','pending','suspended')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.user_roles (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id), role text not null check (role in ('retailer','distributor','admin')), unique(user_id,role), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.retailer_profiles (id uuid primary key default gen_random_uuid(), user_id uuid not null unique references public.profiles(id), approval_notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.distributor_profiles (id uuid primary key default gen_random_uuid(), user_id uuid not null unique references public.profiles(id), allocation_enabled boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.distributor_retailers (id uuid primary key default gen_random_uuid(), distributor_id uuid not null references public.profiles(id), retailer_id uuid not null unique references public.profiles(id), check(distributor_id <> retailer_id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index distributor_retailers_owner on public.distributor_retailers(distributor_id);

create table public.service_categories (id uuid primary key default gen_random_uuid(), name text not null unique, sort_order integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.api_providers (
  id uuid primary key default gen_random_uuid(), name text not null, code text not null unique,
  enabled boolean not null default false, mode text not null default 'live' check(mode in ('demo','live')),
  priority integer not null default 10 check(priority between 1 and 100), timeout_ms integer not null default 15000 check(timeout_ms between 1000 and 60000),
  status text not null default 'disabled' check(status in ('operational','disabled','degraded','maintenance')),
  credential_reference text not null default '',
  -- Activation of a real provider is intentionally blocked until a reviewed migration installs its adapter.
  check(not enabled or (code = 'mock' and mode = 'demo')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.services (
  id uuid primary key default gen_random_uuid(), code text not null unique check(code ~ '^[a-z0-9-]+$'),
  name text not null, description text not null default '', category text not null, icon text not null,
  price bigint not null check(price between 0 and 100000000), distributor_price bigint not null check(distributor_price between 0 and 100000000), provider_cost bigint not null check(provider_cost between 0 and 100000000),
  check(provider_cost <= distributor_price and distributor_price <= price),
  enabled boolean not null default false, maintenance boolean not null default false, sort_order integer not null default 1 check(sort_order between 1 and 1000),
  provider_id uuid references public.api_providers(id), input_schema jsonb not null default '[]'::jsonb check(jsonb_typeof(input_schema) = 'array'),
  requires_consent boolean not null default true, requires_verification boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.service_pricing (id uuid primary key default gen_random_uuid(), service_id uuid not null references public.services(id), retailer_price bigint not null check(retailer_price >= 0), distributor_price bigint not null check(distributor_price >= 0), provider_cost bigint not null check(provider_cost >= 0), check(provider_cost <= distributor_price and distributor_price <= retailer_price), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.provider_service_mappings (id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.api_providers(id), service_id uuid not null references public.services(id), provider_service_code text not null, priority integer not null default 1, enabled boolean not null default false, unique(provider_id,service_id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.wallets (id uuid primary key references public.profiles(id), user_id uuid not null unique references public.profiles(id), check(id = user_id), available bigint not null default 0 check(available between 0 and 9000000000000), reserved bigint not null default 0 check(reserved between 0 and 9000000000000), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.wallet_accounts (id uuid primary key default gen_random_uuid(), account_code text not null unique, user_id uuid references public.profiles(id), kind text not null check(kind in ('available','reserved','system:revenue','system:clearing')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.wallet_ledger_entries (
  id uuid primary key default gen_random_uuid(), journal_id uuid not null, account_id uuid not null references public.wallet_accounts(id), account_kind text not null,
  user_id uuid references public.profiles(id), amount bigint not null check(amount <> 0 and abs(amount) <= 9000000000000),
  kind text not null, reference text not null, unique(journal_id, account_id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index ledger_user_time on public.wallet_ledger_entries(user_id,created_at desc);
create index ledger_reference on public.wallet_ledger_entries(reference);
create table public.customer_authorizations (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id), service_id uuid not null references public.services(id), consent_text text not null, consent_version text not null, verification_method text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.service_requests (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id), service_id uuid not null references public.services(id), service_name text not null,
  amount bigint not null check(amount > 0 and amount <= 100000000), provider_cost bigint not null check(provider_cost >= 0), commission bigint not null check(commission >= 0),
  status text not null default 'created' check(status in ('created','reserved','processing','pending','success','failed','refunded','cancelled','manual_review')),
  masked_reference text not null, idempotency_key text not null, payload_hash text not null, provider_reference text,
  consent_id uuid not null references public.customer_authorizations(id), demo boolean not null default false,
  unique(user_id,idempotency_key), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index requests_user_time on public.service_requests(user_id,created_at desc);
create index requests_status on public.service_requests(status,updated_at);
create index requests_service on public.service_requests(service_id,created_at desc);
create table public.service_transactions (
  id uuid primary key references public.service_requests(id), request_id uuid not null unique references public.service_requests(id), user_id uuid not null references public.profiles(id), service_id uuid not null references public.services(id), service_name text not null,
  amount bigint not null check(amount > 0), provider_cost bigint not null check(provider_cost >= 0), commission bigint not null check(commission >= 0), status text not null check(status in ('created','reserved','processing','pending','success','failed','refunded','cancelled','manual_review')),
  masked_reference text not null, idempotency_key text not null, payload_hash text not null, provider_reference text, consent_id uuid not null references public.customer_authorizations(id), demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.wallet_reservations (id uuid primary key default gen_random_uuid(), request_id uuid not null unique references public.service_requests(id), user_id uuid not null references public.profiles(id), amount bigint not null check(amount > 0), status text not null check(status in ('reserved','captured','released')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.payment_orders (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id), amount bigint not null check(amount between 100 and 1000000), status text not null default 'created' check(status in ('created','paid','failed')), provider text not null check(provider in ('mock','razorpay','cashfree')), provider_order_id text not null unique, payment_reference text unique, idempotency_key text not null, unique(user_id,idempotency_key), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
-- External lookup IDs remain unique text keys; every table has a UUID primary key.
create table public.payment_events (record_id uuid primary key default gen_random_uuid(), id text not null unique, order_id uuid not null references public.payment_orders(id), user_id uuid not null references public.profiles(id), amount bigint not null check(amount > 0), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.refunds (id uuid primary key default gen_random_uuid(), request_id uuid not null unique references public.service_requests(id), user_id uuid not null references public.profiles(id), actor_id uuid not null references public.profiles(id), amount bigint not null check(amount > 0), reason text not null check(char_length(reason) between 5 and 500), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.commissions (id uuid primary key default gen_random_uuid(), request_id uuid not null unique references public.service_requests(id), distributor_id uuid not null references public.profiles(id), retailer_id uuid not null references public.profiles(id), amount bigint not null check(amount > 0), status text not null check(status in ('earned','reversed')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.support_tickets (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id), subject text not null check(char_length(subject) between 5 and 150), category text not null check(category in ('General','Payment','Service','Account','Technical')), description text not null check(char_length(description) between 10 and 4000), transaction_id uuid references public.service_requests(id), status text not null default 'open' check(status in ('open','in_progress','resolved','closed')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.document_files (id uuid primary key default gen_random_uuid(), request_id uuid unique references public.service_requests(id), ticket_id uuid references public.support_tickets(id), user_id uuid not null references public.profiles(id), storage_path text not null unique, mime_type text not null default 'application/pdf' check(mime_type in ('application/pdf','image/png','image/jpeg')), content_hash text not null, expires_at timestamptz not null, deleted_at timestamptz, check((request_id is not null)::int + (ticket_id is not null)::int = 1), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index documents_expiry on public.document_files(expires_at) where deleted_at is null;
create table public.support_messages (id uuid primary key default gen_random_uuid(), ticket_id uuid not null references public.support_tickets(id), user_id uuid not null references public.profiles(id), body text not null check(char_length(body) between 2 and 4000), attachment_id uuid references public.document_files(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index tickets_user_time on public.support_tickets(user_id,created_at desc);
create index messages_ticket_time on public.support_messages(ticket_id,created_at);
create table public.announcements (id uuid primary key default gen_random_uuid(), title text not null check(char_length(title) between 3 and 150), body text not null check(char_length(body) between 5 and 2000), enabled boolean not null default true, tone text not null default 'info' check(tone in ('info','warning','success')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id), title text not null, body text not null, read boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.audit_logs (id uuid primary key default gen_random_uuid(), actor_id uuid not null references public.profiles(id), action text not null, target_id text not null, reason text not null, metadata jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index audit_time on public.audit_logs(created_at desc);
create table public.application_settings (
  record_id uuid primary key default gen_random_uuid(), id text not null unique default gen_random_uuid()::text, type text not null default 'portal',
  portal_name text, support_email text, support_mobile text, whatsapp_url text,
  minimum_recharge bigint check(minimum_recharge between 100 and 100000), maintenance_mode boolean default false, registration_enabled boolean default true,
  announcement_banner text, primary_color text, document_retention_hours integer check(document_retention_hours between 1 and 168),
  privacy_policy text, terms text, refund_policy text, logo_data text, favicon_data text,
  distributor_id uuid references public.profiles(id), name text, expires_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.webhook_events (record_id uuid primary key default gen_random_uuid(), id text not null unique, provider text not null, reference text not null, order_id uuid not null references public.payment_orders(id), payload_hash text not null, unique(provider,reference), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.idempotency_keys (record_id uuid primary key default gen_random_uuid(), id text not null unique, payload_hash text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.rate_limits (record_id uuid primary key default gen_random_uuid(), id text not null unique, count integer not null check(count > 0), expires timestamptz not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create function public.portal_touch_updated() returns trigger language plpgsql set search_path = public as $$ begin new.updated_at = now(); return new; end $$;
do $$ declare t text; begin for t in select tablename from pg_tables where schemaname = 'public' and tablename not in ('wallet_ledger_entries','audit_logs') loop execute format('create trigger touch_updated before update on public.%I for each row execute function public.portal_touch_updated()',t); end loop; end $$;

create function public.portal_immutable() returns trigger language plpgsql set search_path = public as $$ begin raise exception 'Financial ledger and audit records are immutable'; end $$;
create trigger ledger_immutable before update or delete on public.wallet_ledger_entries for each row execute function public.portal_immutable();
create trigger audit_immutable before update or delete on public.audit_logs for each row execute function public.portal_immutable();
create function public.portal_journal_balanced() returns trigger language plpgsql set search_path = public as $$
begin if (select coalesce(sum(amount),0) from public.wallet_ledger_entries where journal_id = new.journal_id) <> 0 then raise exception 'Unbalanced double-entry journal'; end if; return new; end $$;
create constraint trigger balanced_journal after insert on public.wallet_ledger_entries deferrable initially deferred for each row execute function public.portal_journal_balanced();

create function public.portal_is_admin() returns boolean language sql stable security definer set search_path = public as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'active') and coalesce(auth.jwt()->>'aal','aal1') = 'aal2' $$;
create function public.portal_can_view(p_user uuid) returns boolean language sql stable security definer set search_path = public as $$
 select exists(select 1 from public.profiles me where me.id = auth.uid() and me.status = 'active' and (me.id = p_user or public.portal_is_admin() or (me.role = 'distributor' and exists(select 1 from public.distributor_retailers dr where dr.distributor_id = me.id and dr.retailer_id = p_user)))) $$;

-- All browser roles are read-only. Every mutation goes through authorized server routes.
do $$ declare t text; begin for t in select tablename from pg_tables where schemaname = 'public' loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t); execute format('grant all on public.%I to service_role', t); end loop; end $$;
create policy profile_visibility on public.profiles for select to authenticated using(id = auth.uid() or public.portal_can_view(id));
create policy role_visibility on public.user_roles for select to authenticated using(public.portal_can_view(user_id));
create policy retailer_visibility on public.retailer_profiles for select to authenticated using(public.portal_can_view(user_id));
create policy distributor_visibility on public.distributor_profiles for select to authenticated using(user_id = auth.uid() or public.portal_is_admin());
create policy assignment_visibility on public.distributor_retailers for select to authenticated using(distributor_id = auth.uid() or retailer_id = auth.uid() or public.portal_is_admin());
create policy category_visibility on public.service_categories for select to authenticated using(exists(select 1 from public.profiles where id=auth.uid() and status='active'));
create policy catalog_visibility on public.services for select to authenticated using(exists(select 1 from public.profiles where id=auth.uid() and status='active'));
do $$ declare t text; begin foreach t in array array['wallets','wallet_accounts','wallet_ledger_entries','service_requests','service_transactions','wallet_reservations','payment_orders','payment_events','refunds','customer_authorizations'] loop execute format('create policy scoped_visibility on public.%I for select to authenticated using(public.portal_can_view(user_id))',t); end loop; end $$;
create policy ticket_visibility on public.support_tickets for select to authenticated using((user_id=auth.uid() and public.portal_can_view(user_id)) or public.portal_is_admin());
create policy document_visibility on public.document_files for select to authenticated using((user_id = auth.uid() and public.portal_can_view(user_id)) or (ticket_id is not null and public.portal_is_admin()));
create policy message_visibility on public.support_messages for select to authenticated using(exists(select 1 from public.support_tickets t where t.id=ticket_id and (t.user_id=auth.uid() or public.portal_is_admin())));
create policy commissions_visibility on public.commissions for select to authenticated using(distributor_id=auth.uid() or public.portal_is_admin());
create policy announcements_visibility on public.announcements for select to authenticated using(enabled or public.portal_is_admin());
create policy notifications_visibility on public.notifications for select to authenticated using(user_id=auth.uid());
create policy settings_visibility on public.application_settings for select to authenticated using(id='portal' or public.portal_is_admin());
do $$ declare t text; begin foreach t in array array['service_pricing','api_providers','provider_service_mappings','audit_logs','webhook_events'] loop execute format('create policy admin_visibility on public.%I for select to authenticated using(public.portal_is_admin())',t); end loop; end $$;
-- rate_limits and idempotency_keys deliberately have no client policies.

create function public.portal_provision_user() returns trigger language plpgsql security definer set search_path = public as $$
declare v_meta jsonb := new.raw_user_meta_data; v_invite public.application_settings;
begin
  if exists(select 1 from public.application_settings where id='portal' and registration_enabled=false) then raise exception 'Registration is closed'; end if;
  insert into public.profiles(id,full_name,shop_name,email,mobile,state,district,pin_code,role,status)
  values(new.id,left(coalesce(nullif(v_meta->>'full_name',''),'New retailer'),100),left(coalesce(v_meta->>'shop_name',''),150),lower(new.email),coalesce(v_meta->>'mobile',''),coalesce(v_meta->>'state',''),coalesce(v_meta->>'district',''),coalesce(v_meta->>'pin_code',''),'retailer','pending');
  insert into public.user_roles(user_id,role) values(new.id,'retailer');
  insert into public.retailer_profiles(user_id) values(new.id);
  insert into public.wallets(id,user_id) values(new.id,new.id);
  if v_meta->>'invite' is not null then
    select * into v_invite from public.application_settings where id=v_meta->>'invite' and type='retailer_invitation' and expires_at>now();
    if found and exists(select 1 from public.profiles where id=v_invite.distributor_id and role='distributor' and status='active') then insert into public.distributor_retailers(distributor_id,retailer_id) values(v_invite.distributor_id,new.id); end if;
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.portal_provision_user();

revoke all on function public.portal_provision_user() from public,anon,authenticated;
revoke all on function public.portal_is_admin() from public,anon;
revoke all on function public.portal_can_view(uuid) from public,anon;
grant execute on function public.portal_is_admin(),public.portal_can_view(uuid) to authenticated,service_role;

commit;
