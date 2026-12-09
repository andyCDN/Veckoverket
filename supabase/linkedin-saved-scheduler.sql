-- Run in the Supabase SQL Editor only after configuring the Edge function
-- and creating the two Vault secrets documented in docs/linkedin-saved-sync.md.
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'veckoverket_linkedin_saved_cron_key')
    or not exists (select 1 from vault.secrets where name = 'veckoverket_linkedin_saved_project_url') then
    raise exception 'LinkedIn sync Vault secrets are missing';
  end if;
end $$;

-- Job name is stable: scheduling it again replaces the existing schedule.
select cron.schedule('veckoverket-linkedin-saved', '17 * * * *', $cron$
  select net.http_post(
    url := rtrim(project.decrypted_secret, '/') || '/functions/v1/linkedin-saved-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', key.decrypted_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  )
  from vault.decrypted_secrets project, vault.decrypted_secrets key
  where project.name = 'veckoverket_linkedin_saved_project_url'
    and key.name = 'veckoverket_linkedin_saved_cron_key'
    and project.decrypted_secret ~ '^https://[a-z0-9]{20}[.]supabase[.]co/?$';
$cron$);
