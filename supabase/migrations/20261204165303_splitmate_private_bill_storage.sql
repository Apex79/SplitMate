-- Original receipts only. Demo attachments, payment proof, and QR uploads are unchanged.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('splitmate-expense-bills','splitmate-expense-bills',false,6291456,array['image/jpeg','image/png','image/webp']);

alter table splitmate_private.expenses add column bill_object text;
create unique index splitmate_expenses_bill_object on splitmate_private.expenses (bill_object)
  where bill_object is not null;

create function splitmate_private.valid_bill_path(p_name text,p_owner uuid)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    p_owner is not null and length(p_name) between 114 and 115
    and split_part(p_name,'/',1)=p_owner::text
    and p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|png|webp)$',
    false
  )
$$;

create function splitmate_private.can_read_bill(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from splitmate_private.expenses e
    where e.bill_object=p_name and not e.cancelled
      and splitmate_private.member(e.group_id,auth.uid())
      and (e.payer_id=auth.uid() or e.shares ? auth.uid()::text)
  )
$$;

create function splitmate_private.can_remove_unattached_bill(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select splitmate_private.valid_bill_path(p_name,auth.uid()) and not exists (
    select 1 from splitmate_private.expenses e where e.bill_object=p_name
  )
$$;

create policy "SplitMate bill uploads" on storage.objects for insert to authenticated
with check (
  bucket_id='splitmate-expense-bills' and owner_id=auth.uid()::text
  and splitmate_private.valid_bill_path(name,auth.uid())
);
create policy "SplitMate bill reads" on storage.objects for select to authenticated
using (
  bucket_id='splitmate-expense-bills' and (
    (owner_id=auth.uid()::text and splitmate_private.valid_bill_path(name,auth.uid()))
    or splitmate_private.can_read_bill(name)
  )
);
create policy "SplitMate unattached bill removal" on storage.objects for delete to authenticated
using (
  bucket_id='splitmate-expense-bills' and owner_id=auth.uid()::text
  and splitmate_private.can_remove_unattached_bill(name)
);

revoke all on function splitmate_private.valid_bill_path(text,uuid),
  splitmate_private.can_read_bill(text),splitmate_private.can_remove_unattached_bill(text)
  from public, anon, authenticated;
grant execute on function splitmate_private.valid_bill_path(text,uuid),
  splitmate_private.can_read_bill(text),splitmate_private.can_remove_unattached_bill(text)
  to authenticated;

create or replace function public.splitmate_workspace_read() returns jsonb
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
    'expenses', coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'groupId',e.group_id,'payerId',e.payer_id,'name',e.name,'category',e.category,'date',e.expense_date,'amount',e.amount,'method',e.method,'shares',e.shares,'upi',e.upi,'cancelled',e.cancelled,
      'bill',case when not e.cancelled and e.bill_object is not null
          and (e.payer_id=actor or e.shares ? actor::text)
        then 'bill:v1:' || e.bill_object end) order by e.created_at desc,e.id) from my_expenses e),'[]'),
    'settlements', coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'expenseId',s.expense_id,'from',s.debtor_id,'to',e.payer_id,'amount',s.amount,'status',s.status,'submittedAt',case when actor in (s.debtor_id,e.payer_id) then s.submitted_at end,'reason',case when actor in (s.debtor_id,e.payer_id) then s.reason end) order by s.due_at,s.id)
       from splitmate_private.shares s join my_expenses e on e.id=s.expense_id
       where not e.cancelled and (s.debtor_id=actor or e.payer_id=actor or s.status in ('pending','rejected'))),'[]'),
    'activity','[]'::jsonb,'notifications','[]'::jsonb
  ) into result;
  return result;
end $$;

create or replace function public.splitmate_workspace_save_expense(p_request uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); id_value uuid := coalesce((p_data->>'id')::uuid,p_request);
  group_id_value uuid := (p_data->>'groupId')::uuid;
  total bigint; member_count int; saved_shares jsonb; old_expense splitmate_private.expenses;
  bill_ref text := p_data->>'bill'; bill_path text;
begin
  if actor is null or not splitmate_private.member(group_id_value,actor) then
    raise exception 'Group unavailable.' using errcode='42501';
  end if;
  -- Serialize concurrent edits/creation for one expense and with group joins/leaves.
  perform 1 from splitmate_private.groups where id=group_id_value for update;
  if not splitmate_private.member(group_id_value,actor) then raise exception 'Group unavailable.' using errcode='42501'; end if;
  if p_data->>'qr' is not null then
    raise exception 'Use a receiving UPI ID in live groups. Custom QR image uploads are available in the demo.';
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
  if not (p_data ? 'bill') then
    bill_path := old_expense.bill_object;
  elsif bill_ref is not null then
    bill_path := substring(bill_ref from 9);
    if left(bill_ref,8) <> 'bill:v1:'
      or not splitmate_private.valid_bill_path(bill_path,actor)
      or split_part(bill_path,'/',2) <> id_value::text
    then raise exception 'Invalid receipt attachment.' using errcode='23514'; end if;
    if bill_path is distinct from old_expense.bill_object then
      perform 1 from storage.objects o
        where o.bucket_id='splitmate-expense-bills' and o.name=bill_path
          and o.owner_id=actor::text
        for share;
      if not found then raise exception 'Upload the receipt before saving.' using errcode='23514'; end if;
    end if;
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
  insert into splitmate_private.expenses(id,group_id,payer_id,name,category,expense_date,amount,method,shares,upi,bill_object)
  values(id_value,group_id_value,actor,trim(p_data->>'name'),p_data->>'category',(p_data->>'date')::date,total,p_data->>'method',saved_shares,p_data->>'upi',bill_path)
  on conflict (id) do update set name=excluded.name,category=excluded.category,expense_date=excluded.expense_date,
    amount=excluded.amount,method=excluded.method,shares=excluded.shares,upi=excluded.upi,bill_object=excluded.bill_object
  where splitmate_private.expenses.payer_id=actor and splitmate_private.expenses.group_id=group_id_value;
  if not found then raise exception 'Expense unavailable.' using errcode='42501'; end if;
  delete from splitmate_private.shares s where s.expense_id=id_value and coalesce((saved_shares->>s.debtor_id::text)::bigint,0)=0;
  insert into splitmate_private.shares(expense_id,debtor_id,amount)
    select id_value,j.id::uuid,j.value::bigint from jsonb_each_text(saved_shares) j(id,value)
    where j.id<>actor::text and j.value::bigint>0
    on conflict(expense_id,debtor_id) do update set amount=excluded.amount;
  return jsonb_strip_nulls(jsonb_build_object(
    'id',id_value, 'previousBill',case when old_expense.bill_object is distinct from bill_path
      then 'bill:v1:' || old_expense.bill_object end
  ));
end $$;

