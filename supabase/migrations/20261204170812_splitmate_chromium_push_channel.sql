-- Allow only the exact Google Chromium staging push route, not arbitrary google.com URLs.
create or replace function splitmate_private.valid_push_subscription(p_endpoint text,p_p256dh text,p_auth text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    char_length(p_endpoint) between 30 and 2048
    and p_endpoint ~ '^https://(fcm\.googleapis\.com/(fcm/send|wp)/[A-Za-z0-9_:.%/+~=-]+|jmt17\.google\.com/fcm/send/[A-Za-z0-9_:.%/+~=-]+|updates\.push\.services\.mozilla\.com/wpush/v2/[A-Za-z0-9_:.%/+~=-]+|web\.push\.apple\.com/[A-Za-z0-9_:.%/+~=-]+)$'
    and p_p256dh ~ '^B[A-Za-z0-9_-]{86}$'
    and p_auth ~ '^[A-Za-z0-9_-]{22}$', false
  )
$$;

