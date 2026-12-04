-- Private, per-account inbox; independent of device / browser push permissions.
create table splitmate_private.notification_inbox (
  seq bigint generated always as identity primary key,
  id uuid not null unique default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('expense-created','payment-review')),
  expense_id uuid not null references splitmate_private.expenses(id) on delete cascade,
  share_id uuid references splitmate_private.shares(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  check ((kind='payment-review') = (share_id is not null))
);
alter table splitmate_private.notification_inbox enable row level security;
revoke all on table splitmate_private.notification_inbox from public,anon,authenticated;
create index splitmate_inbox_recipient_order on splitmate_private.notification_inbox(recipient_id,seq desc);

create function splitmate_private.add_inbox_notice(p_recipient uuid,p_kind text,p_expense uuid,p_share uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists (
    select 1 from auth.users u where u.id=p_recipient
      and u.raw_user_meta_data->'notifications' is distinct from 'false'::jsonb
  ) then return; end if;
  -- Serialize inserts per recipient so concurrent expenses cannot exceed the stored cap.
  perform pg_advisory_xact_lock(hashtextextended('splitmate:inbox:' || p_recipient::text,0));
  insert into splitmate_private.notification_inbox(recipient_id,kind,expense_id,share_id)
  values(p_recipient,p_kind,p_expense,p_share);
  delete from splitmate_private.notification_inbox n
  where n.recipient_id=p_recipient and n.seq in (
    select older.seq from splitmate_private.notification_inbox older
    where older.recipient_id=p_recipient order by older.seq desc offset 8
  );
end $$;

create function splitmate_private.inbox_new_expense()
returns trigger language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
  if new.cancelled then return new; end if;
  -- Consistent ordering when an expense touches several recipients.
  for recipient in
    select m.user_id from splitmate_private.members m
    where m.group_id=new.group_id and m.user_id<>new.payer_id and new.shares ? m.user_id::text
    order by m.user_id
  loop
    perform splitmate_private.add_inbox_notice(recipient,'expense-created',new.id,null);
  end loop;
  return new;
end $$;
create trigger splitmate_inbox_new_expense
after insert on splitmate_private.expenses for each row
execute function splitmate_private.inbox_new_expense();

create function splitmate_private.inbox_payment_review()
returns trigger language plpgsql security definer set search_path='' as $$
declare receiver uuid;
begin
  select e.payer_id into receiver from splitmate_private.expenses e
  where e.id=new.expense_id and not e.cancelled and e.payer_id<>new.debtor_id
    and splitmate_private.member(e.group_id,e.payer_id)
    and splitmate_private.member(e.group_id,new.debtor_id);
  if receiver is not null then
    perform splitmate_private.add_inbox_notice(receiver,'payment-review',new.expense_id,new.id);
  end if;
  return new;
end $$;
create trigger splitmate_inbox_payment_review
after update of status on splitmate_private.shares for each row
when (old.status in ('pending','rejected') and new.status='awaiting')
execute function splitmate_private.inbox_payment_review();

create function public.splitmate_inbox_read()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(item order by seq desc),'[]'::jsonb) from (
    select n.seq,jsonb_build_object(
      'id',n.id,'kind',case n.kind when 'expense-created' then 'Expenses' else 'Payments' end,
      'title',case when n.kind='expense-created' then 'New expense'
        when s.status='awaiting' then 'Payment needs your review'
        when s.status='confirmed' then 'Payment confirmed' else 'Payment update' end,
      'detail',case when n.kind='expense-created' then e.name || ' · ' || g.name
        when s.status='awaiting' then coalesce(nullif(left(payer.raw_user_meta_data->>'full_name',70),''),'A group member')
          || ' marked ₹' || to_char(s.amount::numeric/100,'FM9999999990.00') || ' as paid.'
        when s.status='confirmed' then e.name || ' · Confirmed'
        else e.name || ' · No longer awaiting review' end,
      'path',case when n.kind='expense-created' then '/expenses/' || e.id::text else '/payments/' || s.id::text end,
      'at',n.created_at,'read',n.read_at is not null
    ) as item
    from splitmate_private.notification_inbox n
    join splitmate_private.expenses e on e.id=n.expense_id and not e.cancelled
    join splitmate_private.groups g on g.id=e.group_id
    left join splitmate_private.shares s on s.id=n.share_id and s.expense_id=e.id
    left join auth.users payer on payer.id=s.debtor_id
    where n.recipient_id=auth.uid() and splitmate_private.member(e.group_id,n.recipient_id)
      and (
        (n.kind='expense-created' and e.shares ? n.recipient_id::text)
        or (n.kind='payment-review' and e.payer_id=n.recipient_id and s.id is not null)
      )
    order by n.seq desc limit 8
  ) visible;
$$;

create function public.splitmate_inbox_mark_read(p_id uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if actor is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  update splitmate_private.notification_inbox
    set read_at=clock_timestamp()
  where recipient_id=actor and read_at is null and (p_id is null or id=p_id);
end $$;

revoke all on function splitmate_private.add_inbox_notice(uuid,text,uuid,uuid),
  splitmate_private.inbox_new_expense(),splitmate_private.inbox_payment_review(),
  public.splitmate_inbox_read(),public.splitmate_inbox_mark_read(uuid)
  from public,anon,authenticated;
grant execute on function public.splitmate_inbox_read(),public.splitmate_inbox_mark_read(uuid)
  to authenticated;
