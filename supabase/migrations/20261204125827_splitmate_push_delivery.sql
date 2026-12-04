-- Device opt-ins and at-most-once delivery claims. Endpoint/key material is private.
create table splitmate_private.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint_hash bytea not null unique,
  endpoint text,
  p256dh text,
  auth_key text,
  opted_in boolean not null default true,
  created_at timestamptz not null default now(),
  check (
    (opted_in and endpoint is not null and p256dh is not null and auth_key is not null)
    or (not opted_in and endpoint is null and p256dh is null and auth_key is null)
  )
);
create index splitmate_opted_in_devices on splitmate_private.push_devices(user_id) where opted_in;
create table splitmate_private.push_deliveries (
  id uuid primary key default gen_random_uuid(),
  share_id uuid not null references splitmate_private.shares on delete cascade,
  device_id uuid not null references splitmate_private.push_devices on delete cascade,
  claimed_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  result text check (result in ('accepted','skipped','gone','failed')),
  unique (share_id,device_id)
);
alter table splitmate_private.push_devices enable row level security;
alter table splitmate_private.push_deliveries enable row level security;

create function splitmate_private.valid_push_subscription(p_endpoint text,p_p256dh text,p_auth text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    char_length(p_endpoint) between 30 and 2048
    and p_endpoint ~ '^https://(fcm\.googleapis\.com/(fcm/send|wp)/[A-Za-z0-9_:.%/+~=-]+|updates\.push\.services\.mozilla\.com/wpush/v2/[A-Za-z0-9_:.%/+~=-]+|web\.push\.apple\.com/[A-Za-z0-9_:.%/+~=-]+)$'
    and p_p256dh ~ '^B[A-Za-z0-9_-]{86}$'
    and p_auth ~ '^[A-Za-z0-9_-]{22}$', false
  )
$$;

create function public.splitmate_push_register(p_endpoint text,p_p256dh text,p_auth text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid();
begin
  if actor is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  if not splitmate_private.valid_push_subscription(p_endpoint,p_p256dh,p_auth) then
    raise exception 'Unsupported Web Push subscription.' using errcode='23514';
  end if;
  -- Lock per user to prevent unbounded device enumeration or registration abuse.
  perform 1 from auth.users where id=actor for update;
  if not exists (select 1 from splitmate_private.push_devices
      where user_id=actor and endpoint_hash=sha256(convert_to(p_endpoint,'UTF8')) and opted_in)
    and (select count(*) from splitmate_private.push_devices where user_id=actor and opted_in) >= 10
  then raise exception 'Too many enabled devices.' using errcode='23514'; end if;
  insert into splitmate_private.push_devices(user_id,endpoint_hash,endpoint,p256dh,auth_key)
  values(actor,sha256(convert_to(p_endpoint,'UTF8')),p_endpoint,p_p256dh,p_auth)
  on conflict(endpoint_hash) do update set user_id=actor,endpoint=excluded.endpoint,p256dh=excluded.p256dh,
      auth_key=excluded.auth_key,opted_in=true
    where splitmate_private.push_devices.user_id=actor or not splitmate_private.push_devices.opted_in;
  if not found then
    raise exception 'This device belongs to another signed-in account. Disable its reminders first.' using errcode='42501';
  end if;
  return true;
end $$;

create function public.splitmate_push_registered(p_endpoint text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from splitmate_private.push_devices where user_id=auth.uid() and opted_in
    and char_length(p_endpoint) between 30 and 2048 and endpoint_hash=sha256(convert_to(p_endpoint,'UTF8'))
  );
$$;

create function public.splitmate_push_unregister(p_endpoint text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  if char_length(p_endpoint) between 30 and 2048 then
    update splitmate_private.push_devices set opted_in=false,endpoint=null,p256dh=null,auth_key=null
      where user_id=auth.uid() and endpoint_hash=sha256(convert_to(p_endpoint,'UTF8'));
  end if;
  return true;
end $$;

create function public.splitmate_push_claim(p_limit integer default 30) returns table(id uuid)
language sql security definer set search_path = '' as $$
  insert into splitmate_private.push_deliveries(share_id,device_id)
  select s.id,d.id from splitmate_private.shares s
  join splitmate_private.expenses e on e.id=s.expense_id and not e.cancelled
  join splitmate_private.push_devices d on d.user_id=s.debtor_id and d.opted_in
  where s.status in ('pending','rejected') and s.due_at <= now()
    and splitmate_private.member(e.group_id,s.debtor_id)
    and not exists (select 1 from splitmate_private.push_deliveries p where p.share_id=s.id and p.device_id=d.id)
  order by s.due_at,s.id,d.id
  limit greatest(0,least(coalesce(p_limit,30),50))
  on conflict (share_id,device_id) do nothing
  returning push_deliveries.id;
$$;

create function public.splitmate_push_start(p_id uuid)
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
    join splitmate_private.push_devices d on d.id=p.device_id and d.user_id=s.debtor_id and d.opted_in
    where p.id=marked and splitmate_private.member(e.group_id,s.debtor_id);
  if not found then
    update splitmate_private.push_deliveries set finished_at=now(),result='skipped' where id=marked;
  end if;
end $$;

create function public.splitmate_push_finish(p_id uuid,p_result text,p_endpoint_hash text)
returns void language plpgsql security definer set search_path = '' as $$
declare retired_id uuid;
begin
  if p_result not in ('accepted','gone','failed','skipped') or p_result is null then
    raise exception 'Unsupported delivery result.';
  end if;
  update splitmate_private.push_deliveries set finished_at=now(),result=p_result
    where id=p_id and started_at is not null and finished_at is null returning device_id into retired_id;
  if p_result='gone' and retired_id is not null then
    update splitmate_private.push_devices set opted_in=false,endpoint=null,p256dh=null,auth_key=null
      where id=retired_id and encode(endpoint_hash,'hex')=p_endpoint_hash;
  end if;
end $$;

revoke all on function public.splitmate_push_register(text,text,text), public.splitmate_push_registered(text),
  public.splitmate_push_unregister(text), public.splitmate_push_claim(integer),
  public.splitmate_push_start(uuid), public.splitmate_push_finish(uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.splitmate_push_register(text,text,text), public.splitmate_push_registered(text),
  public.splitmate_push_unregister(text) to authenticated;
grant execute on function public.splitmate_push_claim(integer),
  public.splitmate_push_start(uuid), public.splitmate_push_finish(uuid,text,text) to service_role;
