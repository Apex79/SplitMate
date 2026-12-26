-- Opt-in group settlement mode. Original expenses/shares remain the ledger of
-- obligations; confirmed group transfers adjust that ledger without rewriting it.
alter table splitmate_private.groups add column simplify_debts boolean not null default false;

create table splitmate_private.group_transfers (
  id uuid primary key,
  group_id uuid not null references splitmate_private.groups(id) on delete cascade,
  sender_id uuid not null references auth.users(id),
  receiver_id uuid not null references auth.users(id),
  amount bigint not null check (amount between 1 and 9007199254740991),
  status text not null default 'reserved' check (status in ('reserved','awaiting','confirmed','rejected','cancelled')),
  receiver_upi text not null check (receiver_upi ~ '^[A-Za-z0-9._-][A-Za-z0-9._-]{1,255}@[A-Za-z0-9.-]{2,64}$'),
  created_at timestamptz not null default now(),
  reason text check (char_length(reason) <= 240),
  check (sender_id <> receiver_id)
);
alter table splitmate_private.group_transfers enable row level security;
create index splitmate_group_transfer_group on splitmate_private.group_transfers(group_id);
-- One in-flight payment per group; never create a second route against money
-- that may have already left the sender's account.
create unique index splitmate_group_transfer_active on splitmate_private.group_transfers(group_id)
where status in ('reserved','awaiting');

create function splitmate_private.group_net(p_group uuid)
returns table(user_id uuid, amount bigint)
language sql stable set search_path = '' as $$
  with entries as (
    select m.user_id, 0::bigint amount from splitmate_private.members m where m.group_id=p_group
    union all
    select s.debtor_id, -s.amount from splitmate_private.shares s
      join splitmate_private.expenses e on e.id=s.expense_id
      where e.group_id=p_group and not e.cancelled and s.status<>'confirmed'
    union all
    select e.payer_id, s.amount from splitmate_private.shares s
      join splitmate_private.expenses e on e.id=s.expense_id
      where e.group_id=p_group and not e.cancelled and s.status<>'confirmed'
    union all
    select t.sender_id,t.amount from splitmate_private.group_transfers t
      where t.group_id=p_group and t.status='confirmed'
    union all
    select t.receiver_id,-t.amount from splitmate_private.group_transfers t
      where t.group_id=p_group and t.status='confirmed'
  )
  select entries.user_id, sum(entries.amount)::bigint from entries group by entries.user_id;
$$;

create function splitmate_private.group_debt_plan(p_group uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  debtors uuid[]; creditors uuid[]; debts bigint[]; credits bigint[];
  i integer:=1; j integer:=1; value bigint; net jsonb; suggestions jsonb:='[]';
  history jsonb; version text;
begin
  if exists (select 1 from splitmate_private.group_net(p_group) n where abs(n.amount::numeric)>9007199254740991)
     or (select coalesce(sum(n.amount),0) from splitmate_private.group_net(p_group) n)<>0
  then raise exception 'Group balances cannot be safely reconciled.'; end if;
  if exists (select 1 from splitmate_private.group_net(p_group) n where n.amount<>0
    and not splitmate_private.member(p_group,n.user_id))
  then raise exception 'A former member has an outstanding balance. Contact the group admin.'; end if;
  select coalesce(jsonb_object_agg(n.user_id::text,n.amount),'{}') into net
    from splitmate_private.group_net(p_group) n;
  -- These inputs change on any financial mutation, not merely on a different net result.
  select md5(jsonb_build_array(
     (select simplify_debts from splitmate_private.groups where id=p_group),
     (select jsonb_agg(m.user_id order by m.user_id) from splitmate_private.members m where m.group_id=p_group),
     (select jsonb_agg(to_jsonb(e) order by e.id) from splitmate_private.expenses e where e.group_id=p_group),
     (select jsonb_agg(to_jsonb(s) order by s.id) from splitmate_private.shares s join splitmate_private.expenses e on e.id=s.expense_id where e.group_id=p_group),
     (select jsonb_agg(to_jsonb(t) order by t.id) from splitmate_private.group_transfers t where t.group_id=p_group)
    )::text) into version;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'groupId',t.group_id,'from',t.sender_id,'to',t.receiver_id,
    'amount',t.amount,'status',t.status,'createdAt',t.created_at,
    'upi',case when t.sender_id=auth.uid() and t.status='reserved' then t.receiver_upi end,
    'reason',case when auth.uid() in (t.sender_id,t.receiver_id) then t.reason end
  ) order by t.created_at desc,t.id),'[]') into history
    from splitmate_private.group_transfers t where t.group_id=p_group;
  if not exists(select 1 from splitmate_private.group_transfers where group_id=p_group and status in ('reserved','awaiting')) then
    select array_agg(n.user_id order by n.amount,n.user_id),array_agg(-n.amount order by n.amount,n.user_id)
      into debtors,debts from splitmate_private.group_net(p_group) n where n.amount<0;
    select array_agg(n.user_id order by n.amount desc,n.user_id),array_agg(n.amount order by n.amount desc,n.user_id)
      into creditors,credits from splitmate_private.group_net(p_group) n where n.amount>0;
    while i<=coalesce(array_length(debtors,1),0) and j<=coalesce(array_length(creditors,1),0) loop
      value:=least(debts[i],credits[j]);
      suggestions:=suggestions || jsonb_build_array(jsonb_build_object('from',debtors[i],'to',creditors[j],'amount',value));
      debts[i]:=debts[i]-value; credits[j]:=credits[j]-value;
      if debts[i]=0 then i:=i+1; end if;
      if credits[j]=0 then j:=j+1; end if;
    end loop;
  end if;
  return jsonb_build_object('net',net,'version',version,'suggestions',suggestions,'transfers',history);
end $$;

create function public.splitmate_group_debt_command(p_group uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); g splitmate_private.groups; t splitmate_private.group_transfers;
  plan jsonb; recipient uuid; value bigint; request_id uuid; receiving_upi text; next_status text;
begin
  if actor is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  select * into g from splitmate_private.groups where id=p_group for update;
  if not found or not splitmate_private.member(p_group,actor) then
    raise exception 'Group unavailable.' using errcode='42501';
  end if;
  if p_action='setDebtMode' then
    if actor<>g.admin_id then raise exception 'Only the group admin can change debt mode.' using errcode='42501'; end if;
    if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'Invalid debt mode.'; end if;
    if (p_data->>'enabled')::boolean=g.simplify_debts then return '{}'; end if;
    if (p_data->>'enabled')::boolean then
      if exists(select 1 from splitmate_private.shares s join splitmate_private.expenses e on e.id=s.expense_id
        where e.group_id=p_group and not e.cancelled and s.status='awaiting') then
        raise exception 'Review all submitted expense payments before enabling simplified settlements.';
      end if;
      perform splitmate_private.group_debt_plan(p_group);
    elsif exists (select 1 from splitmate_private.group_transfers where group_id=p_group and status in ('reserved','awaiting','confirmed')) then
      raise exception 'Cannot restore expense-by-expense payments after simplified transfers have been started or confirmed.';
    end if;
    update splitmate_private.groups set simplify_debts=(p_data->>'enabled')::boolean where id=p_group;
    return '{}';
  end if;
  if not g.simplify_debts then raise exception 'Simplified settlements are not enabled.'; end if;
  if p_action='reserveGroupTransfer' then
    request_id:=(p_data->>'requestId')::uuid; recipient:=(p_data->>'to')::uuid;
    if request_id is null or recipient is null or recipient=actor
       or not splitmate_private.member(p_group,recipient) or
       coalesce(p_data->>'amount','') !~ '^[0-9]{1,16}$' then
      raise exception 'Invalid group transfer.';
    end if;
    value:=(p_data->>'amount')::bigint;
    -- Idempotency for retries after an uncertain response.
    select * into t from splitmate_private.group_transfers where id=request_id;
    if found then
      if t.group_id=p_group and t.sender_id=actor and t.receiver_id=recipient and t.amount=value
      then return jsonb_build_object('id',request_id); end if;
      raise exception 'Transfer request unavailable.' using errcode='42501';
    end if;
    plan:=splitmate_private.group_debt_plan(p_group);
    if (plan->>'version') is distinct from (p_data->>'version') or not exists (
      select 1 from jsonb_array_elements(plan->'suggestions') s(item)
      where s.item->>'from'=actor::text and s.item->>'to'=recipient::text and value between 1 and (s.item->>'amount')::bigint
    ) then raise exception 'Settlement plan changed. Refresh and review the latest suggestion.'; end if;
    select u.raw_user_meta_data->>'upi_id' into receiving_upi from auth.users u where u.id=recipient;
    if receiving_upi is null or receiving_upi !~ '^[A-Za-z0-9._-][A-Za-z0-9._-]{1,255}@[A-Za-z0-9.-]{2,64}$' then
      raise exception 'The recipient must set a valid UPI ID in their profile first.';
    end if;
    insert into splitmate_private.group_transfers(id,group_id,sender_id,receiver_id,amount,receiver_upi)
    values(request_id,p_group,actor,recipient,value,receiving_upi);
    return jsonb_build_object('id',request_id);
  elsif p_action='updateGroupTransfer' then
    select * into t from splitmate_private.group_transfers where id=(p_data->>'id')::uuid and group_id=p_group for update;
    if not found or actor not in (t.sender_id,t.receiver_id) then raise exception 'Transfer unavailable.' using errcode='42501'; end if;
    next_status:=p_data->>'status';
    if (actor=t.sender_id and next_status in ('awaiting','cancelled') and t.status='reserved')
      or (actor=t.receiver_id and next_status in ('confirmed','rejected') and t.status='awaiting') then
      update splitmate_private.group_transfers set status=next_status,
        reason=case when next_status='rejected' then nullif(left(trim(p_data->>'reason'),240),'') end where id=t.id;
    elsif t.status=next_status and ((actor=t.sender_id and next_status in ('awaiting','cancelled'))
          or (actor=t.receiver_id and next_status in ('confirmed','rejected'))) then
      -- Retry of an already applied transition; never create another transfer.
      return jsonb_build_object('id',t.id);
    else raise exception 'Only the sender can submit/cancel; only the receiver can confirm or reject.' using errcode='42501';
    end if;
    return jsonb_build_object('id',t.id);
  end if;
  raise exception 'Unsupported group-debt action.';
end $$;

-- Keep the legacy implementation callable only behind checked wrappers.
alter function public.splitmate_workspace_read() set schema splitmate_private;
revoke all on function splitmate_private.splitmate_workspace_read() from public,anon,authenticated;
create function public.splitmate_workspace_read() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb; group_rows jsonb; plans jsonb;
begin
  result:=splitmate_private.splitmate_workspace_read();
  select coalesce(jsonb_agg(item || jsonb_build_object('simplifyDebts',g.simplify_debts) order by ord),'[]')
    into group_rows from jsonb_array_elements(result->'groups') with ordinality j(item,ord)
    join splitmate_private.groups g on g.id=(item->>'id')::uuid;
  select coalesce(jsonb_object_agg(g.id::text,splitmate_private.group_debt_plan(g.id)),'{}')
    into plans from splitmate_private.groups g
    where g.simplify_debts and splitmate_private.member(g.id,auth.uid());
  return result || jsonb_build_object('groups',group_rows,'debtPlans',plans);
end $$;

alter function public.splitmate_workspace_settlement(uuid,text,text) set schema splitmate_private;
revoke all on function splitmate_private.splitmate_workspace_settlement(uuid,text,text) from public,anon,authenticated;
create function public.splitmate_workspace_settlement(p_id uuid,p_status text,p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g splitmate_private.groups; target_group uuid;
begin
  select e.group_id into target_group from splitmate_private.shares s join splitmate_private.expenses e on e.id=s.expense_id
    where s.id=p_id and auth.uid() in (s.debtor_id,e.payer_id);
  if not found or not splitmate_private.member(target_group,auth.uid()) then
    raise exception 'Payment unavailable.' using errcode='42501'; end if;
  select * into g from splitmate_private.groups where id=target_group for update;
  if g.simplify_debts then raise exception 'This group uses simplified settlements. Open group balances instead.'; end if;
  return splitmate_private.splitmate_workspace_settlement(p_id,p_status,p_reason);
end $$;

create function splitmate_private.check_group_expense_edit(p_expense uuid,p_group uuid)
returns void language plpgsql stable set search_path = '' as $$
begin
  if exists (select 1 from splitmate_private.groups g where g.id=p_group and g.simplify_debts)
    and exists (select 1 from splitmate_private.expenses e
      where e.id=p_expense and e.group_id=p_group and e.payer_id=auth.uid() and (
        not splitmate_private.member(p_group,e.payer_id) or
        exists (select 1 from jsonb_object_keys(e.shares) j(id)
          where not splitmate_private.member(p_group,j.id::uuid))
      ))
  then raise exception 'Expenses involving former members are locked to preserve settled balances.'; end if;
end $$;
alter function public.splitmate_workspace_save_expense(uuid,jsonb) set schema splitmate_private;
revoke all on function splitmate_private.splitmate_workspace_save_expense(uuid,jsonb) from public,anon,authenticated;
create function public.splitmate_workspace_save_expense(p_request uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g_id uuid:=(p_data->>'groupId')::uuid;
begin
  if auth.uid() is null or not splitmate_private.member(g_id,auth.uid()) then
    raise exception 'Group unavailable.' using errcode='42501'; end if;
  perform 1 from splitmate_private.groups g where g.id=g_id for update;
  if p_data->>'id' is not null then
    perform splitmate_private.check_group_expense_edit((p_data->>'id')::uuid,g_id);
  end if;
  return splitmate_private.splitmate_workspace_save_expense(p_request,p_data);
end $$;
revoke all on function public.splitmate_workspace_save_expense(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.splitmate_workspace_save_expense(uuid,jsonb) to authenticated;

alter function public.splitmate_workspace_cancel(uuid) set schema splitmate_private;
revoke all on function splitmate_private.splitmate_workspace_cancel(uuid) from public,anon,authenticated;
create function public.splitmate_workspace_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare target_group uuid;
begin
  select e.group_id into target_group from splitmate_private.expenses e where e.id=p_id and e.payer_id=auth.uid();
  if not found then raise exception 'Expense unavailable.' using errcode='42501'; end if;
  perform 1 from splitmate_private.groups where id=target_group for update;
  perform splitmate_private.check_group_expense_edit(p_id,target_group);
  return splitmate_private.splitmate_workspace_cancel(p_id);
end $$;

alter function public.splitmate_workspace_group(text,uuid,jsonb) set schema splitmate_private;
revoke all on function splitmate_private.splitmate_workspace_group(text,uuid,jsonb) from public,anon,authenticated;
create function public.splitmate_workspace_group(p_action text,p_id uuid default null,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g splitmate_private.groups; actor uuid:=auth.uid();
begin
  if p_action='leaveGroup' then
    select * into g from splitmate_private.groups where id=p_id for update;
    if found and g.simplify_debts then
      if actor is null or not splitmate_private.member(p_id,actor) then raise exception 'Group unavailable.' using errcode='42501'; end if;
      if g.admin_id=actor then raise exception 'The group admin cannot leave.'; end if;
      if exists(select 1 from splitmate_private.group_net(p_id) n where n.user_id=actor and n.amount<>0)
        or exists(select 1 from splitmate_private.group_transfers where group_id=p_id and status in ('reserved','awaiting'))
      then raise exception 'Resolve outstanding group payments before leaving.'; end if;
      delete from splitmate_private.members where group_id=p_id and user_id=actor;
      return jsonb_build_object('id',p_id);
    end if;
  end if;
  return splitmate_private.splitmate_workspace_group(p_action,p_id,p_data);
end $$;

revoke all on function public.splitmate_workspace_read(),public.splitmate_workspace_settlement(uuid,text,text),
  public.splitmate_workspace_cancel(uuid),public.splitmate_workspace_group(text,uuid,jsonb),
  public.splitmate_group_debt_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.splitmate_workspace_read(),public.splitmate_workspace_settlement(uuid,text,text),
  public.splitmate_workspace_cancel(uuid),public.splitmate_workspace_group(text,uuid,jsonb),
  public.splitmate_group_debt_command(uuid,text,jsonb) to authenticated;

-- A simplified group has no payable original-share reminders.
create or replace function public.splitmate_push_claim(p_limit integer default 30) returns table(id uuid)
language sql security definer set search_path = '' as $$
  insert into splitmate_private.push_deliveries(share_id,device_id)
  select s.id,d.id from splitmate_private.shares s
  join splitmate_private.expenses e on e.id=s.expense_id and not e.cancelled
    join splitmate_private.groups g on g.id=e.group_id and not g.simplify_debts
  join splitmate_private.push_devices d on d.user_id=s.debtor_id and d.opted_in
  where s.status in ('pending','rejected') and s.due_at <= now()
    and splitmate_private.member(e.group_id,s.debtor_id)
    and not exists (select 1 from splitmate_private.push_deliveries p where p.share_id=s.id and p.device_id=d.id)
  order by s.due_at,s.id,d.id
  limit greatest(0,least(coalesce(p_limit,30),50))
  on conflict (share_id,device_id) do nothing
  returning push_deliveries.id;
$$;

create or replace function public.splitmate_push_start(p_id uuid)
returns table(endpoint text,p256dh text,auth_key text,endpoint_hash text)
language plpgsql security definer set search_path = '' as $$
declare marked uuid;
begin
  -- Take this claim once, and re-check share state at the last DB step before sending.
  update splitmate_private.push_deliveries p set started_at=now()
  where p.id=p_id and p.started_at is null and p.claimed_at > now()-interval '10 minutes'
  returning p.id into marked;
  if marked is null then return; end if;
  return query
    select d.endpoint,d.p256dh,d.auth_key,encode(d.endpoint_hash,'hex')
    from splitmate_private.push_deliveries p
    join splitmate_private.shares s on s.id=p.share_id and s.status in ('pending','rejected')
    join splitmate_private.expenses e on e.id=s.expense_id and not e.cancelled
    join splitmate_private.groups g on g.id=e.group_id and not g.simplify_debts
    join splitmate_private.push_devices d on d.id=p.device_id and d.user_id=s.debtor_id and d.opted_in
    where p.id=marked and splitmate_private.member(e.group_id,s.debtor_id);
  if not found then
    update splitmate_private.push_deliveries set finished_at=now(),result='skipped' where id=marked;
  end if;
end $$;

-- The helpers never form an anonymous or authenticated callable data surface.
revoke all on function splitmate_private.group_net(uuid),splitmate_private.group_debt_plan(uuid),
  splitmate_private.check_group_expense_edit(uuid,uuid) from public,anon,authenticated;
