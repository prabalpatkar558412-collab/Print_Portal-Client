begin;
create function public.portal_account(p_user uuid, p_kind text) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_code text;
begin
  v_code := case when p_kind like 'system:%' then p_kind else p_user::text || ':' || p_kind end;
  insert into public.wallet_accounts(account_code,user_id,kind) values(v_code,case when p_kind like 'system:%' then null else p_user end,p_kind) on conflict(account_code) do nothing;
  select id into v_id from public.wallet_accounts where account_code=v_code; return v_id;
end $$;
create function public.portal_post(p_user uuid, p_from text, p_to text, p_amount bigint, p_kind text, p_reference text) returns void language plpgsql security definer set search_path = public as $$
declare v_journal uuid := gen_random_uuid(); v_from uuid; v_to uuid;
begin
  if p_amount <= 0 then raise exception 'Invalid ledger amount'; end if;
  v_from := public.portal_account(p_user,p_from); v_to := public.portal_account(p_user,p_to);
  insert into public.wallet_ledger_entries(journal_id,account_id,account_kind,user_id,amount,kind,reference) values
    (v_journal,v_from,p_from,case when p_from like 'system:%' then null else p_user end,-p_amount,p_kind,p_reference),
    (v_journal,v_to,p_to,case when p_to like 'system:%' then null else p_user end,p_amount,p_kind,p_reference);
end $$;

create function public.portal_finance(p_operation text, p_args jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := (p_args->>'actor')::uuid; v_user public.profiles; v_service public.services;
  v_wallet public.wallets; v_source public.wallets; v_request public.service_requests; v_order public.payment_orders;
  v_target uuid; v_amount bigint; v_price bigint; v_status text; v_key text; v_previous public.idempotency_keys;
  v_journal uuid; v_from uuid; v_to uuid; v_assignment public.distributor_retailers;
begin
  select * into v_user from public.profiles where id=v_actor;
  -- Verified webhooks must be able to settle a real captured payment after account suspension.
  if not found or (v_user.status <> 'active' and p_operation <> 'credit_payment') then raise exception 'Active account required'; end if;
  if p_operation = 'reserve' then
    -- Per-user wallet lock serializes concurrent idempotency checks and prevents overspending.
    select * into v_wallet from public.wallets where user_id=v_actor for update;
    select * into v_request from public.service_requests where user_id=v_actor and idempotency_key=p_args->>'key';
    if found then
      if v_request.payload_hash <> p_args->>'payload_hash' then raise exception 'Idempotency conflict'; end if;
      return to_jsonb(v_request) || '{"replay":true}'::jsonb;
    end if;
    if exists(select 1 from public.application_settings where id='portal' and maintenance_mode=true) then raise exception 'Service temporarily unavailable.'; end if;
    select * into v_service from public.services where id=(p_args->>'service_id')::uuid for share;
    if not found or not v_service.enabled or v_service.maintenance or v_service.price<=0 then raise exception 'Service temporarily unavailable.'; end if;
    if not exists(select 1 from public.api_providers where id=v_service.provider_id and enabled and status='operational') then raise exception 'Service temporarily unavailable.'; end if;
    if not exists(select 1 from public.customer_authorizations where id=(p_args->>'consent_id')::uuid and user_id=v_actor and service_id=v_service.id) then raise exception 'Customer authorization required'; end if;
    v_price := case when v_user.role='distributor' then v_service.distributor_price else v_service.price end;
    if v_wallet.available < v_price then raise exception 'Insufficient wallet balance'; end if;
    update public.wallets set available=available-v_price,reserved=reserved+v_price where id=v_actor;
    insert into public.service_requests(id,user_id,service_id,service_name,amount,provider_cost,commission,status,masked_reference,idempotency_key,payload_hash,consent_id,demo)
    values((p_args->>'request_id')::uuid,v_actor,v_service.id,v_service.name,v_price,v_service.provider_cost,greatest(0,v_service.price-v_service.distributor_price),'processing',p_args->>'masked_reference',p_args->>'key',p_args->>'payload_hash',(p_args->>'consent_id')::uuid,coalesce((p_args->>'demo')::boolean,false)) returning * into v_request;
    insert into public.service_transactions select v_request.id,v_request.id,v_request.user_id,v_request.service_id,v_request.service_name,v_request.amount,v_request.provider_cost,v_request.commission,v_request.status,v_request.masked_reference,v_request.idempotency_key,v_request.payload_hash,v_request.provider_reference,v_request.consent_id,v_request.demo,v_request.created_at,v_request.updated_at;
    insert into public.wallet_reservations(request_id,user_id,amount,status) values(v_request.id,v_actor,v_price,'reserved');
    perform public.portal_post(v_actor,'available','reserved',v_price,'reservation',v_request.id::text);
    return to_jsonb(v_request);
  elsif p_operation in ('settle','refund') then
    select * into v_request from public.service_requests where id=(p_args->>'request_id')::uuid for update;
    if not found then raise exception 'Request not found'; end if;
    if not (v_user.role='admin' or (v_actor=v_request.user_id and p_operation='settle')) then raise exception 'Forbidden'; end if;
    select * into v_wallet from public.wallets where user_id=v_request.user_id for update;
    if p_operation='refund' then
      if exists(select 1 from public.refunds where request_id=v_request.id) then return to_jsonb(v_request); end if;
      if v_request.status<>'success' then raise exception 'Only successful requests can be refunded'; end if;
      if length(trim(coalesce(p_args->>'reason',''))) < 5 then raise exception 'A refund reason is required'; end if;
      perform public.portal_post(v_request.user_id,'system:revenue','available',v_request.amount,'refund',v_request.id::text);
      update public.wallets set available=available+v_request.amount where id=v_request.user_id;
      insert into public.refunds(request_id,user_id,actor_id,amount,reason) values(v_request.id,v_request.user_id,v_actor,v_request.amount,p_args->>'reason');
      insert into public.audit_logs(actor_id,action,target_id,reason,metadata) values(v_actor,'request.refund',v_request.id::text,p_args->>'reason',jsonb_build_object('amount',v_request.amount));
      update public.commissions set status='reversed' where request_id=v_request.id;
      v_status := 'refunded';
    else
      if v_request.status in ('success','failed','refunded','cancelled') then return to_jsonb(v_request); end if;
      v_status := p_args->>'status';
      if v_status not in ('success','failed','pending','manual_review') then raise exception 'Invalid settlement status'; end if;
      if p_args->>'reason' is not null and v_user.role='admin' then insert into public.audit_logs(actor_id,action,target_id,reason,metadata) values(v_actor,'request.resolve',v_request.id::text,p_args->>'reason',jsonb_build_object('status',v_status)); end if;
      if v_status in ('success','failed') then
        perform public.portal_post(v_request.user_id,'reserved',case when v_status='success' then 'system:revenue' else 'available' end,v_request.amount,case when v_status='success' then 'service_debit' else 'release' end,v_request.id::text);
        update public.wallets set reserved=reserved-v_request.amount,available=available+case when v_status='failed' then v_request.amount else 0 end where id=v_request.user_id;
        update public.wallet_reservations set status=case when v_status='success' then 'captured' else 'released' end where request_id=v_request.id;
        if v_status='success' and v_request.commission>0 then
          select * into v_assignment from public.distributor_retailers where retailer_id=v_request.user_id;
          if found then insert into public.commissions(request_id,distributor_id,retailer_id,amount,status) values(v_request.id,v_assignment.distributor_id,v_request.user_id,v_request.commission,'earned') on conflict(request_id) do nothing; end if;
        end if;
      end if;
    end if;
    update public.service_requests set status=v_status,provider_reference=coalesce(nullif(p_args->>'provider_reference',''),provider_reference) where id=v_request.id returning * into v_request;
    update public.service_transactions set status=v_status,provider_reference=v_request.provider_reference where id=v_request.id;
    return to_jsonb(v_request);
  elsif p_operation='credit_payment' then
    select * into v_order from public.payment_orders where id=(p_args->>'order_id')::uuid for update;
    if not found then raise exception 'Payment order not found'; end if;
    if not (v_order.user_id=v_actor or v_user.role='admin') then raise exception 'Forbidden'; end if;
    if v_order.status='paid' then return to_jsonb(v_order); end if;
    if v_order.status<>'created' or not coalesce((p_args->>'verified')::boolean,false) then raise exception 'Payment must be verified'; end if;
    select * into v_wallet from public.wallets where user_id=v_order.user_id for update;
    perform public.portal_post(v_order.user_id,'system:clearing','available',v_order.amount,'payment_credit',v_order.id::text);
    update public.wallets set available=available+v_order.amount where id=v_order.user_id;
    insert into public.payment_events(id,order_id,user_id,amount) values(p_args->>'event_id',v_order.id,v_order.user_id,v_order.amount);
    update public.payment_orders set status='paid',payment_reference=p_args->>'payment_reference' where id=v_order.id returning * into v_order;
    return to_jsonb(v_order);
  elsif p_operation in ('adjust','allocate') then
    if not ((p_operation='adjust' and v_user.role='admin') or (p_operation='allocate' and v_user.role='distributor')) then raise exception 'Forbidden'; end if;
    if length(trim(coalesce(p_args->>'reason',''))) < 5 then raise exception 'A reason is required'; end if;
    v_target := (p_args->>'user_id')::uuid; v_amount := (p_args->>'amount')::bigint; v_key := v_actor::text || ':' || (p_args->>'key');
    if v_amount=0 or abs(v_amount)>10000000 then raise exception 'Invalid adjustment amount'; end if;
    -- Acquire both wallets in deterministic UUID order to prevent deadlocks during allocations.
    perform 1 from public.wallets where user_id in (v_actor,v_target) order by user_id for update;
    select * into v_previous from public.idempotency_keys where id=v_key;
    if found then if v_previous.payload_hash<>p_args->>'payload_hash' then raise exception 'Idempotency conflict'; end if; return to_jsonb(v_previous); end if;
    select * into v_wallet from public.wallets where user_id=v_target;
    if not found then raise exception 'Target wallet not found'; end if;
    if p_operation='allocate' then
      if v_amount<=0 or not exists(select 1 from public.distributor_retailers where distributor_id=v_actor and retailer_id=v_target) then raise exception 'Retailer not assigned'; end if;
      select * into v_source from public.wallets where user_id=v_actor;
      if v_source.available<v_amount then raise exception 'Insufficient wallet balance'; end if;
      v_journal := gen_random_uuid(); v_from := public.portal_account(v_actor,'available'); v_to := public.portal_account(v_target,'available');
      update public.wallets set available=available-v_amount where id=v_actor;
      insert into public.wallet_ledger_entries(journal_id,account_id,account_kind,user_id,amount,kind,reference) values
        (v_journal,v_from,'available',v_actor,-v_amount,'allocation',v_key),(v_journal,v_to,'available',v_target,v_amount,'allocation',v_key);
    else
      if v_wallet.available+v_amount<0 then raise exception 'Adjustment would make balance negative'; end if;
      perform public.portal_post(v_target,case when v_amount>0 then 'system:clearing' else 'available' end,case when v_amount>0 then 'available' else 'system:clearing' end,abs(v_amount),'admin_adjustment',v_key);
    end if;
    update public.wallets set available=available+v_amount where id=v_target;
    insert into public.audit_logs(actor_id,action,target_id,reason,metadata) values(v_actor,p_operation,v_target::text,p_args->>'reason',jsonb_build_object('amount',v_amount));
    insert into public.idempotency_keys(id,payload_hash) values(v_key,p_args->>'payload_hash') returning * into v_previous;
    return to_jsonb(v_previous);
  end if;
  raise exception 'Unknown financial operation';
end $$;

create function public.portal_rate_limit(p_key text, p_limit integer, p_window integer) returns boolean language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  insert into public.rate_limits(id,count,expires) values(p_key,1,now()+make_interval(secs=>p_window))
  on conflict(id) do update set count=case when rate_limits.expires<=now() then 1 else rate_limits.count+1 end,expires=case when rate_limits.expires<=now() then now()+make_interval(secs=>p_window) else rate_limits.expires end returning count into v_count;
  return v_count <= p_limit;
end $$;
revoke all on function public.portal_account(uuid,text),public.portal_post(uuid,text,text,bigint,text,text),public.portal_finance(text,jsonb),public.portal_rate_limit(text,integer,integer) from public,anon,authenticated;
grant execute on function public.portal_finance(text,jsonb),public.portal_rate_limit(text,integer,integer) to service_role;
commit;
