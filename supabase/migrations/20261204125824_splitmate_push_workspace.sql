-- Authoritative source for the first shared expense/payment workflow.
-- Private tables are not exposed to PostgREST. Public RPCs gate each operation.
create schema splitmate_private;
revoke all on schema splitmate_private from public, anon, authenticated;

create table splitmate_private.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  description text not null default '' check (char_length(description) <= 350),
  icon text not null default 'spark' check (char_length(icon) <= 30),
  admin_id uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
);
create table splitmate_private.members (
  group_id uuid not null references splitmate_private.groups on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (group_id, user_id)
);
create index splitmate_members_by_user on splitmate_private.members(user_id, group_id);

create table splitmate_private.expenses (
  id uuid primary key,
  group_id uuid not null references splitmate_private.groups on delete cascade,
  payer_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 100),
  category text not null check (category in ('Food','Groceries','Travel','Entertainment','Shopping','Rent','Utilities','Education','Other')),
  expense_date date not null,
  amount bigint not null check (amount between 1 and 99999999999),
  method text not null check (method in ('equal','custom')),
  shares jsonb not null,
  upi text not null check (upi ~ '^[A-Za-z0-9._-][A-Za-z0-9._-]{1,255}@[A-Za-z0-9.-]{2,64}$'),
  cancelled boolean not null default false,
  created_at timestamptz not null default now()
);
create index splitmate_expenses_by_group on splitmate_private.expenses(group_id);
create table splitmate_private.shares (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references splitmate_private.expenses on delete cascade,
  debtor_id uuid not null references auth.users(id) on delete cascade,
  amount bigint not null check (amount between 1 and 99999999999),
  status text not null default 'pending' check (status in ('pending','awaiting','confirmed','rejected')),
  due_at timestamptz not null default (now() + interval '24 hours'),
  submitted_at timestamptz,
  reason text check (char_length(reason) <= 240),
  unique (expense_id, debtor_id)
);
create index splitmate_unpaid_by_due on splitmate_private.shares(due_at, debtor_id)
  where status in ('pending','rejected');
alter table splitmate_private.groups enable row level security;
alter table splitmate_private.members enable row level security;
alter table splitmate_private.expenses enable row level security;
alter table splitmate_private.shares enable row level security;

create function splitmate_private.member(p_group uuid, p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from splitmate_private.members where group_id = p_group and user_id = p_user
  )
$$;

create function public.splitmate_workspace_read() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid(); result jsonb;
begin
  if actor is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  with my_groups as (
    select g.* from splitmate_private.groups g
    join splitmate_private.members m on m.group_id=g.id and m.user_id=actor
  ), my_expenses as (
    select e.* from splitmate_private.expenses e join my_groups g on g.id=e.group_id
  ), peers as (
    select distinct m.user_id from splitmate_private.members m join my_groups g on g.id=m.group_id
    where m.user_id <> actor
  )
  select jsonb_build_object(
    'profile', (select jsonb_build_object('id',u.id,'email',coalesce(u.email,''),
        'name', coalesce(nullif(left(u.raw_user_meta_data->>'full_name',70),''),'Member'),
        'upi', case when u.raw_user_meta_data->>'upi_id' ~ '^[A-Za-z0-9._-][A-Za-z0-9._-]{1,255}@[A-Za-z0-9.-]{2,64}$' then u.raw_user_meta_data->>'upi_id' end,
        'reminders', coalesce(u.raw_user_meta_data->'reminders','true'::jsonb) <> 'false'::jsonb,
        'notifications', coalesce(u.raw_user_meta_data->'notifications','true'::jsonb) <> 'false'::jsonb)
      from auth.users u where u.id=actor),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',coalesce(nullif(left(u.raw_user_meta_data->>'full_name',70),''),'Member'))) from auth.users u join peers p on p.user_id=u.id),'[]'),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'description',g.description,'icon',g.icon,'adminId',g.admin_id,'code',g.invite_code,'members',(select jsonb_agg(m.user_id order by m.user_id) from splitmate_private.members m where m.group_id=g.id)) order by g.name,g.id) from my_groups g),'[]'),
    'expenses', coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'groupId',e.group_id,'payerId',e.payer_id,'name',e.name,'category',e.category,'date',e.expense_date,'amount',e.amount,'method',e.method,'shares',e.shares,'upi',e.upi,'cancelled',e.cancelled) order by e.created_at desc,e.id) from my_expenses e),'[]'),
    'settlements', coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'expenseId',s.expense_id,'from',s.debtor_id,'to',e.payer_id,'amount',s.amount,'status',s.status,'submittedAt',case when actor in (s.debtor_id,e.payer_id) then s.submitted_at end,'reason',case when actor in (s.debtor_id,e.payer_id) then s.reason end) order by s.due_at,s.id)
       from splitmate_private.shares s join my_expenses e on e.id=s.expense_id
       where not e.cancelled and (s.debtor_id=actor or e.payer_id=actor or s.status in ('pending','rejected'))),'[]'),
    'activity','[]'::jsonb,'notifications','[]'::jsonb
  ) into result;
  return result;
end $$;

create function public.splitmate_workspace_group(p_action text, p_id uuid default null, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); target splitmate_private.groups; result_id uuid;
begin
  if actor is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  if p_data ? 'image' and p_data->>'image' is not null then
    raise exception 'Shared group images require private storage; remove the image or use the demo.';
  end if;
  if p_action='createGroup' then
    insert into splitmate_private.groups(name,description,icon,admin_id)
    values (trim(p_data->>'name'), coalesce(p_data->>'description',''),coalesce(p_data->>'icon','spark'),actor)
    returning id into result_id;
    insert into splitmate_private.members values (result_id,actor);
  elsif p_action='joinGroup' then
    select * into target from splitmate_private.groups where invite_code=upper(trim(p_data->>'code')) for update;
    if not found then raise exception 'Invalid invitation code.'; end if;
    insert into splitmate_private.members values (target.id,actor) on conflict do nothing;
    result_id := target.id;
  else
    select * into target from splitmate_private.groups where id=p_id for update;
    if not found or not splitmate_private.member(p_id,actor) then
      raise exception 'Group unavailable.' using errcode='42501';
    end if;
    if p_action='leaveGroup' then
      if target.admin_id=actor then raise exception 'The group admin cannot leave.'; end if;
      if exists (select 1 from splitmate_private.shares s join splitmate_private.expenses e on e.id=s.expense_id
                 where e.group_id=p_id and not e.cancelled and s.status<>'confirmed' and actor in (s.debtor_id,e.payer_id)) then
        raise exception 'Settle outstanding shares before leaving.';
      end if;
      delete from splitmate_private.members where group_id=p_id and user_id=actor;
    elsif target.admin_id <> actor then
      raise exception 'Only the group admin can do that.' using errcode='42501';
    elsif p_action='rotateCode' then
      update splitmate_private.groups set invite_code=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)) where id=p_id;
    elsif p_action='editGroup' then
      update splitmate_private.groups set name=trim(p_data->>'name'),
        description=coalesce(p_data->>'description',''),icon=coalesce(p_data->>'icon','spark') where id=p_id;
    else raise exception 'Unsupported group action.';
    end if;
    result_id := p_id;
  end if;
  return jsonb_build_object('id',result_id);
end $$;

create function public.splitmate_workspace_save_expense(p_request uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); id_value uuid := coalesce((p_data->>'id')::uuid,p_request);
  group_id_value uuid := (p_data->>'groupId')::uuid;
  total bigint; member_count int; saved_shares jsonb; old_expense splitmate_private.expenses;
begin
  if actor is null or not splitmate_private.member(group_id_value,actor) then
    raise exception 'Group unavailable.' using errcode='42501';
  end if;
  -- Serialize concurrent edits/creation for one expense and with group joins/leaves.
  perform 1 from splitmate_private.groups where id=group_id_value for update;
  if not splitmate_private.member(group_id_value,actor) then raise exception 'Group unavailable.' using errcode='42501'; end if;
  if p_data->>'bill' is not null or p_data->>'qr' is not null then
    raise exception 'Live bill or QR images require private storage. Use UPI ID or keep attachments in the demo.';
  end if;
  select * into old_expense from splitmate_private.expenses where id=id_value for update;
  if found then
    if old_expense.payer_id <> actor or old_expense.group_id <> group_id_value then
      raise exception 'Only the expense creator can update it.' using errcode='42501';
    end if;
    if p_data->>'id' is null then return jsonb_build_object('id',id_value); end if;
    if old_expense.cancelled or exists (select 1 from splitmate_private.shares where expense_id=id_value and status in ('awaiting','confirmed')) then
      raise exception 'This expense can no longer be edited.';
    end if;
  elsif p_data->>'id' is not null then raise exception 'Expense not found.';
  end if;
  if p_data->>'amount' !~ '^[0-9]{1,11}$' or p_data->>'amount' is null then raise exception 'Invalid amount.'; end if;
  total := (p_data->>'amount')::bigint;
  if total < 1 or total > 99999999999 then raise exception 'Invalid amount.'; end if;
  if jsonb_typeof(p_data->'shares') is distinct from 'object' then raise exception 'Invalid shares.'; end if;
  select count(*) into member_count from jsonb_object_keys(p_data->'shares');
  if member_count < 1 or member_count > 100 or exists (
    select 1 from jsonb_object_keys(p_data->'shares') j(id)
    where not exists (select 1 from splitmate_private.members m where m.group_id=group_id_value and m.user_id::text=j.id)
  ) then raise exception 'Choose participants in this group.'; end if;
  if p_data->>'method'='equal' then
    select jsonb_object_agg(id,total/member_count + case when pos <= total%member_count then 1 else 0 end)
      into saved_shares from (select id,row_number() over(order by id collate "C") pos from jsonb_object_keys(p_data->'shares') j(id)) ordered;
  else
    saved_shares := p_data->'shares';
    if exists (select 1 from jsonb_each_text(saved_shares) j(id,value) where j.value is null or j.value !~ '^[0-9]{1,11}$') then raise exception 'Invalid shares.'; end if;
    if (select sum(j.value::bigint) from jsonb_each_text(saved_shares) j(id,value)) <> total then raise exception 'Shares must add up to the expense total.'; end if;
  end if;
  insert into splitmate_private.expenses(id,group_id,payer_id,name,category,expense_date,amount,method,shares,upi)
  values(id_value,group_id_value,actor,trim(p_data->>'name'),p_data->>'category',(p_data->>'date')::date,total,p_data->>'method',saved_shares,p_data->>'upi')
  on conflict (id) do update set name=excluded.name,category=excluded.category,expense_date=excluded.expense_date,
    amount=excluded.amount,method=excluded.method,shares=excluded.shares,upi=excluded.upi
  where splitmate_private.expenses.payer_id=actor and splitmate_private.expenses.group_id=group_id_value;
  if not found then raise exception 'Expense unavailable.' using errcode='42501'; end if;
  delete from splitmate_private.shares s where s.expense_id=id_value and coalesce((saved_shares->>s.debtor_id::text)::bigint,0)=0;
  insert into splitmate_private.shares(expense_id,debtor_id,amount)
    select id_value,j.id::uuid,j.value::bigint from jsonb_each_text(saved_shares) j(id,value)
    where j.id<>actor::text and j.value::bigint>0
    on conflict(expense_id,debtor_id) do update set amount=excluded.amount;
  return jsonb_build_object('id',id_value);
end $$;

create function public.splitmate_workspace_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); target splitmate_private.expenses;
begin
  if actor is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  select * into target from splitmate_private.expenses where id=p_id and payer_id=actor for update;
  if not found or not splitmate_private.member(target.group_id,actor) then
    raise exception 'Expense unavailable.' using errcode='42501';
  end if;
  if exists (select 1 from splitmate_private.shares where expense_id=p_id and status in ('awaiting','confirmed')) then
    raise exception 'This expense can no longer be cancelled.';
  end if;
  update splitmate_private.expenses set cancelled=true where id=p_id;
  return '{}'::jsonb;
end $$;

create function public.splitmate_workspace_settlement(p_id uuid, p_status text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); share splitmate_private.shares; target splitmate_private.expenses;
begin
  if actor is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  select e.* into target from splitmate_private.expenses e join splitmate_private.shares s on s.expense_id=e.id
    where s.id=p_id and actor in (s.debtor_id,e.payer_id) for update of e;
  if not found or target.cancelled or not splitmate_private.member(target.group_id,actor) then
    raise exception 'Payment unavailable.' using errcode='42501';
  end if;
  select * into share from splitmate_private.shares where id=p_id for update;
  if not found then raise exception 'Payment unavailable.' using errcode='42501'; end if;
  if p_status='awaiting' and share.debtor_id=actor and share.status in ('pending','rejected') then
    update splitmate_private.shares set status='awaiting',submitted_at=now(),reason=null where id=p_id;
  elsif p_status in ('rejected','confirmed') and target.payer_id=actor and share.status='awaiting' then
    update splitmate_private.shares set status=p_status,reason=case when p_status='rejected' then nullif(left(trim(p_reason),240),'') end where id=p_id;
  else raise exception 'Only the sender can submit; only the receiver can confirm or reject a submitted payment.' using errcode='42501';
  end if;
  return '{}'::jsonb;
end $$;

revoke all on function public.splitmate_workspace_read(), public.splitmate_workspace_group(text,uuid,jsonb),
  public.splitmate_workspace_save_expense(uuid,jsonb), public.splitmate_workspace_cancel(uuid),
  public.splitmate_workspace_settlement(uuid,text,text) from public, anon, authenticated;
grant execute on function public.splitmate_workspace_read(), public.splitmate_workspace_group(text,uuid,jsonb),
  public.splitmate_workspace_save_expense(uuid,jsonb), public.splitmate_workspace_cancel(uuid),
  public.splitmate_workspace_settlement(uuid,text,text) to authenticated;
