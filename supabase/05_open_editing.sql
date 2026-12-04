-- ============================================================================
-- Mainframe 05 — record results and change targets without signing in.
-- Run once in the Supabase SQL editor, after 02_view_links.sql. Safe to re-run.
--
-- Whoever can open the board through a live view link (?k=<token>) can now
-- also save: results through save_results(), targets through save_targets().
-- Signed-in members still can too. The tables stay closed to everyone else;
-- these two functions are the only way in, and each checks the token first.
-- Revoke a link (view_links.revoked = true) and its saving stops with it.
-- ============================================================================

create or replace function public.board_writer(p_token text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_label text;
begin
  if public.is_member() then
    return coalesce(auth.jwt() ->> 'email', 'member');
  end if;
  select label into v_label from public.view_links where token = p_token and not revoked;
  if v_label is null then
    raise exception 'This board is private.' using errcode = '42501';
  end if;
  update public.view_links set last_used_at = now() where token = p_token;
  return 'view link: ' || v_label;
end
$$;

revoke all on function public.board_writer(text) from public;

-- One business's targets. p_rows: [{measure_code, target, applicable, quarter_targets}]
create or replace function public.save_targets(p_token text, p_company uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  perform public.board_writer(p_token);
  insert into public.company_measures (company_id, measure_code, target, applicable, quarter_targets)
  select p_company,
         r ->> 'measure_code',
         nullif(r ->> 'target', '')::numeric,
         coalesce((r ->> 'applicable')::boolean, true),
         case when jsonb_typeof(r -> 'quarter_targets') = 'array'
              then array(select nullif(q, 'null')::numeric from jsonb_array_elements_text(r -> 'quarter_targets') q)
         end
  from jsonb_array_elements(p_rows) r
  on conflict (company_id, measure_code) do update
    set target = excluded.target,
        applicable = excluded.applicable,
        quarter_targets = excluded.quarter_targets;
  get diagnostics n = row_count;
  return n;
end
$$;

-- One business's results for one month. p_rows: [{measure_code, actual, target, detail}];
-- p_clear: measure codes whose result was emptied.
create or replace function public.save_results(p_token text, p_company uuid, p_period date, p_rows jsonb, p_clear text[] default '{}')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_who text := public.board_writer(p_token);
  n integer := 0;
  m integer;
begin
  insert into public.kpi_actuals (company_id, measure_code, period, actual, target, source, detail, updated_by, updated_at)
  select p_company,
         r ->> 'measure_code',
         p_period,
         (r ->> 'actual')::numeric,
         nullif(r ->> 'target', '')::numeric,
         'manual',
         case when jsonb_typeof(r -> 'detail') = 'object' then r -> 'detail' end,
         v_who,
         now()
  from jsonb_array_elements(p_rows) r
  on conflict (company_id, measure_code, period) do update
    set actual = excluded.actual,
        target = excluded.target,
        source = 'manual',
        detail = excluded.detail,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;
  get diagnostics n = row_count;

  delete from public.kpi_actuals
  where company_id = p_company and period = p_period and measure_code = any (coalesce(p_clear, '{}'));
  get diagnostics m = row_count;
  return n + m;
end
$$;

revoke all on function public.save_targets(text, uuid, jsonb) from public;
revoke all on function public.save_results(text, uuid, date, jsonb, text[]) from public;
grant execute on function public.save_targets(text, uuid, jsonb) to anon, authenticated;
grant execute on function public.save_results(text, uuid, date, jsonb, text[]) to anon, authenticated;
