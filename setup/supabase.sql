-- Run in Supabase: SQL Editor > New query > paste > Run. Safe to run again after an update.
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
  lang             text,
  session_id       uuid,
  stage            text,
  fit              boolean,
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

-- Safe to run again on a table made by an earlier version: adds what's new.
alter table public.responses add column if not exists lang text;
-- v15: Part 1 and Part 2 are separate rows that share a session_id.
alter table public.responses add column if not exists session_id uuid;
alter table public.responses add column if not exists stage text;
alter table public.responses add column if not exists fit boolean;
alter table public.responses drop constraint if exists stage_values;
alter table public.responses add constraint stage_values check (stage is null or stage in ('screener', 'full'));
alter table public.responses drop constraint if exists short_lang;
alter table public.responses add constraint short_lang check (lang is null or lang in ('en', 'el'));

alter table public.responses enable row level security;

-- The public (anon) key may insert, and nothing else.
drop policy if exists "public can submit" on public.responses;
create policy "public can submit" on public.responses
  for insert to anon
  with check (survey_version in ('v12', 'v13', 'v14', 'v15', 'v16') and path in ('connected', 'paste', 'noai'));

revoke all on public.responses from anon, authenticated;
grant insert on public.responses to anon;
