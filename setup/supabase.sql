-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Creates the responses table and lets the public site ADD rows only.
-- Nobody using the public key can read, change or delete responses.

create table if not exists public.responses (
  id               uuid primary key,
  created_at       timestamptz not null default now(),
  survey_version   text not null,
  path             text,
  source           text,
  ref              text,
  name             text,
  contact          text,
  wants_call       text,
  answers          jsonb not null,
  duration_seconds integer,
  user_agent       text,
  completed_at     timestamptz,
  constraint answers_is_object check (jsonb_typeof(answers) = 'object'),
  constraint answers_size check (pg_column_size(answers) < 32000),
  constraint short_fields check (
    coalesce(length(name), 0) <= 300 and coalesce(length(contact), 0) <= 300 and
    coalesce(length(source), 0) <= 40 and coalesce(length(ref), 0) <= 80 and
    coalesce(length(user_agent), 0) <= 300
  )
);

alter table public.responses enable row level security;

-- The public (anon) key may insert, and nothing else.
drop policy if exists "public can submit" on public.responses;
create policy "public can submit" on public.responses
  for insert to anon
  with check (survey_version = 'v12' and path in ('connected', 'paste', 'noai'));

revoke all on public.responses from anon;
grant insert on public.responses to anon;
