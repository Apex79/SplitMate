-- Apply separately after enabling pg_cron/pg_net and configuring the Edge Function.
-- Vault secrets only: splitmate_reminders_url and splitmate_scheduler_secret.
-- Use the verified HTTPS URL of this project's deployed send-splitmate-reminders function.
select cron.schedule('splitmate-payment-reminders', '*/15 * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='splitmate_reminders_url'),
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='splitmate_scheduler_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 45000
  );
$job$);
