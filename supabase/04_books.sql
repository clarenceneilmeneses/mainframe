-- ============================================================================
-- Mainframe 04 — the businesses' own books, kept in the database.
-- Run once in the Supabase SQL editor, after 03_scorecards.sql. Safe to re-run.
--
-- The monthly figures read from each business's income-statement workbook
-- (scripts/import-books.mjs --write) live here, not in the website's code, so
-- only members and holders of a live view link can see them, through
-- board_data(). Nobody writes here from the site: the import uses the secret key.
-- ============================================================================

begin;

create table if not exists public.company_books (
  company_slug text primary key,
  data         jsonb not null,
  updated_at   timestamptz not null default now()
);

alter table public.company_books enable row level security;

drop policy if exists "members read" on public.company_books;
create policy "members read" on public.company_books
  for select to authenticated using (public.is_member());

-- board_data() as in 03_scorecards.sql, plus 'books'.
create or replace function public.board_data(p_token text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (
    public.is_member()
    or exists (select 1 from public.view_links v where v.token = p_token and not v.revoked)
  ) then
    raise exception 'This board is private.' using errcode = '42501';
  end if;

  if p_token is not null then
    update public.view_links set last_used_at = now() where token = p_token;
  end if;

  return jsonb_build_object(
    'scorecards',      coalesce((select jsonb_agg(to_jsonb(s) order by s.sort) from public.scorecards s), '[]'::jsonb),
    'companies',       coalesce((select jsonb_agg(to_jsonb(c) order by c.sort) from public.companies c), '[]'::jsonb),
    'categories',      coalesce((select jsonb_agg(to_jsonb(k) order by k.sort) from public.kpi_categories k), '[]'::jsonb),
    'measures',        coalesce((select jsonb_agg(to_jsonb(m) order by m.sort) from public.kpi_measures m), '[]'::jsonb),
    'companyMeasures', coalesce((select jsonb_agg(to_jsonb(cm)) from public.company_measures cm), '[]'::jsonb),
    'actuals',         coalesce((select jsonb_agg(to_jsonb(a) order by a.period) from public.kpi_actuals a), '[]'::jsonb),
    'books',           coalesce((select jsonb_object_agg(b.company_slug, b.data) from public.company_books b), '{}'::jsonb)
  );
end
$$;

revoke all on function public.board_data(text) from public;
grant execute on function public.board_data(text) to anon, authenticated;

commit;
