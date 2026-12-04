-- An immutable submission version distinguishes a retry from a legitimate resubmission.
-- No backfill: only a new pending/rejected -> awaiting transition queues an alert.
alter table splitmate_private.shares add column payment_review_version bigint not null default 0;
create table splitmate_private.payment_review_push_outbox (
  id uuid primary key default gen_random_uuid(),
  share_id uuid not null references splitmate_private.shares(id) on delete cascade,
  submission_version bigint not null,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null references splitmate_private.push_devices(id) on delete cascade,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  result text check (result in ('accepted','gone','failed','skipped')),
  unique (share_id, submission_version, device_id)
);
alter table splitmate_private.payment_review_push_outbox enable row level security;
create index splitmate_payment_review_push_created on splitmate_private.payment_review_push_outbox (created_at);
create index splitmate_payment_review_push_pending on splitmate_private.payment_review_push_outbox (created_at,id)
  where started_at is null;

create function splitmate_private.enqueue_payment_review_push()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  wake_url text;
  wake_secret text;
begin
  new.payment_review_version := old.payment_review_version+1;

  insert into splitmate_private.payment_review_push_outbox (share_id,submission_version,recipient_id,device_id)
  select new.id,new.payment_review_version,e.payer_id,d.id
  from splitmate_private.expenses e
  join splitmate_private.push_devices d on d.user_id=e.payer_id and d.opted_in
  where e.id=new.expense_id and not e.cancelled and e.payer_id<>new.debtor_id
    and splitmate_private.member(e.group_id,e.payer_id)
    and splitmate_private.member(e.group_id,new.debtor_id)
  on conflict (share_id,submission_version,device_id) do nothing;

  if found then
    -- pg_net dispatches only after commit. The existing cron handles queued fallback work.
    begin
      select decrypted_secret into wake_url from vault.decrypted_secrets
        where name='splitmate_reminders_url';
      select decrypted_secret into wake_secret from vault.decrypted_secrets
        where name='splitmate_scheduler_secret';
      if wake_url is not null and char_length(wake_secret)>=32 then
        perform net.http_post(
          url := wake_url,
          headers := jsonb_build_object('content-type','application/json','authorization','Bearer ' || wake_secret),
          body := jsonb_build_object('event','payment-submitted'),
          timeout_milliseconds := 45000
        );
      end if;
    exception when others then
      raise warning 'Could not wake the SplitMate payment review notification worker; scheduler will retry dispatch.';
    end;
  end if;
  return new;
end $$;

create trigger splitmate_payment_review_push
before update of status on splitmate_private.shares
for each row
when (old.status in ('pending','rejected') and new.status='awaiting')
execute function splitmate_private.enqueue_payment_review_push();

create function public.splitmate_payment_review_push_claim(p_limit integer default 25)
returns table (id uuid,payment_id uuid,endpoint text,p256dh text,auth_key text,endpoint_hash text)
language plpgsql security definer set search_path = '' as $$
begin
  delete from splitmate_private.payment_review_push_outbox o where o.created_at < now()-interval '7 days';
  return query
    with candidates as (
      select o.id,d.endpoint,d.p256dh,d.auth_key,d.endpoint_hash
      from splitmate_private.payment_review_push_outbox o
      join splitmate_private.shares s on s.id=o.share_id and s.status='awaiting'
        and s.payment_review_version=o.submission_version
      join splitmate_private.expenses e on e.id=s.expense_id and e.payer_id=o.recipient_id and not e.cancelled
      join splitmate_private.push_devices d on d.id=o.device_id and d.opted_in and d.user_id=o.recipient_id
      where o.started_at is null and o.created_at > now()-interval '1 hour'
        and splitmate_private.member(e.group_id,o.recipient_id)
        and splitmate_private.member(e.group_id,s.debtor_id)
      order by o.created_at,o.id
      limit greatest(0,least(coalesce(p_limit,25),50))
      for update of o skip locked
    )
    update splitmate_private.payment_review_push_outbox o set started_at=now()
    from candidates c where c.id=o.id
    returning o.id,o.share_id,c.endpoint,c.p256dh,c.auth_key,encode(c.endpoint_hash,'hex');
end $$;

create function public.splitmate_payment_review_push_finish(p_id uuid,p_result text,p_endpoint_hash text)
returns void language plpgsql security definer set search_path = '' as $$
declare retired_id uuid;
begin
  if p_result is null or p_result not in ('accepted','gone','failed','skipped') then
    raise exception 'Unsupported delivery result.';
  end if;
  update splitmate_private.payment_review_push_outbox o set finished_at=now(),result=p_result
    where o.id=p_id and o.started_at is not null and o.finished_at is null
    returning o.device_id into retired_id;
  if p_result='gone' and retired_id is not null then
    update splitmate_private.push_devices set opted_in=false,endpoint=null,p256dh=null,auth_key=null
      where id=retired_id and encode(endpoint_hash,'hex')=p_endpoint_hash;
  end if;
end $$;

revoke all on function splitmate_private.enqueue_payment_review_push() from public,anon,authenticated;
revoke all on function public.splitmate_payment_review_push_claim(integer),
  public.splitmate_payment_review_push_finish(uuid,text,text) from public,anon,authenticated;
grant execute on function public.splitmate_payment_review_push_claim(integer),
  public.splitmate_payment_review_push_finish(uuid,text,text) to service_role;
