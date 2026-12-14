-- PostgREST runs STABLE functions in a read-only transaction: typer_device_id()'s «last seen» update then failed
-- («cannot execute UPDATE in a read-only transaction») and the typer's feed broke. The feed becomes VOLATILE
-- (it records when the PC was last seen), and the update is skipped in any read-only call.
alter function public.phone_sale_feed(text) volatile;

create or replace function public.typer_device_id() returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  v_tok text := nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-typer-token', '');
  v_id uuid;
begin
  if v_tok is null or length(v_tok) < 32 then return null; end if;
  select d.id into v_id from typer_devices d where d.token_hash = public.typer_sha(v_tok) and d.status = 'approved';
  if v_id is not null and current_setting('transaction_read_only') = 'off' then
    update typer_devices set last_seen_at = now()
     where id = v_id and (last_seen_at is null or last_seen_at < now() - interval '1 minute');
  end if;
  return v_id;
end $$;
revoke all on function public.typer_device_id() from public, anon, authenticated;
