begin;
-- Server-only transaction wrapper. All identifiers are checked against the schema and a fixed table allowlist.
-- Zod in the route service validates the fields; this function makes mutation + audit indivisible.
create function public.portal_manage(p_actor uuid,p_action text,p_target text,p_reason text,p_mutations jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_mutation jsonb; v_table text; v_op text; v_value jsonb; v_columns text; v_column text; v_result jsonb; v_id text;
begin
  if not exists(select 1 from public.profiles where id=p_actor and role='admin' and status='active') then raise exception 'Administrator access required'; end if;
  if length(trim(p_reason))<5 or length(p_reason)>500 then raise exception 'A reason is required'; end if;
  if jsonb_typeof(p_mutations)<>'array' or jsonb_array_length(p_mutations)>100 then raise exception 'Invalid mutations'; end if;
  for v_mutation in select value from jsonb_array_elements(p_mutations) loop
    v_table := v_mutation->>'table'; v_op := v_mutation->>'operation'; v_id := v_mutation->>'id';
    if v_table not in ('profiles','user_roles','services','service_pricing','api_providers','announcements','distributor_retailers','application_settings') then raise exception 'Management table not permitted'; end if;
    if v_table='profiles' and v_id=p_actor::text then raise exception 'Cannot change own access'; end if;
    if v_op='remove' then
      if v_table not in ('user_roles','distributor_retailers') then raise exception 'Deletion not permitted'; end if;
      execute format('delete from public.%I where id::text=$1',v_table) using v_id;
    elsif v_op in ('insert','update') then
      v_value := case when v_op='insert' then v_mutation->'row' else v_mutation->'patch' end;
      if jsonb_typeof(v_value)<>'object' or v_value='{}'::jsonb then raise exception 'Invalid mutation value'; end if;
      v_columns := '';
      for v_column in select jsonb_object_keys(v_value) loop
        if not exists(select 1 from information_schema.columns where table_schema='public' and table_name=v_table and column_name=v_column) then raise exception 'Unknown field'; end if;
        if v_op='update' and v_column in ('id','created_at','updated_at') then raise exception 'Immutable field'; end if;
        v_columns := v_columns || case when v_columns='' then '' else ',' end || quote_ident(v_column);
      end loop;
      if v_op='insert' then
        execute format('insert into public.%I(%s) select %s from jsonb_populate_record(null::public.%I,$1) returning to_jsonb(%I.*)',v_table,v_columns,v_columns,v_table,v_table) into v_result using v_value;
      else
        execute format('update public.%I set (%s)=(select %s from jsonb_populate_record(null::public.%I,$1)) where id::text=$2 returning to_jsonb(%I.*)',v_table,v_columns,v_columns,v_table,v_table) into v_result using v_value,v_id;
        if v_result is null then raise exception 'Record not found'; end if;
      end if;
    else raise exception 'Invalid management operation';
    end if;
  end loop;
  insert into public.audit_logs(actor_id,action,target_id,reason,metadata) values(p_actor,p_action,p_target,p_reason,jsonb_build_object('mutation_count',jsonb_array_length(p_mutations)));
  return coalesce(v_result,jsonb_build_object('id',p_target));
end $$;
revoke all on function public.portal_manage(uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.portal_manage(uuid,text,text,text,jsonb) to service_role;
commit;
