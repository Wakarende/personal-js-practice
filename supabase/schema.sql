-- Joy's JS Practice App — Database Schema
-- Run this in the Supabase SQL editor before seeding

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ============================================================
-- PROBLEMS
-- ============================================================
create table if not exists problems (
  id                   uuid primary key default gen_random_uuid(),
  title                text not null,
  body                 text not null,
  difficulty           int not null check (difficulty between 1 and 5),
  stage                int not null check (stage between 1 and 5),
  starter_code         text not null default '',
  hints                jsonb not null default '[]',
  tests                jsonb not null default '[]',
  discussion_questions jsonb not null default '[]',
  tags                 text[] not null default '{}',
  created_at           timestamp with time zone default now()
);

-- ============================================================
-- SESSIONS
-- ============================================================
create table if not exists sessions (
  id                      uuid primary key default gen_random_uuid(),
  problem_id              uuid not null references problems(id),
  started_at              timestamp with time zone not null,
  ended_at                timestamp with time zone,
  seconds_elapsed         int,
  hints_used              int not null default 0,
  first_hint_at_seconds   int,
  all_tests_passed        boolean not null default false,
  test_results            jsonb not null default '[]',
  discussion_attempted    boolean not null default false,
  discussion_score        int check (discussion_score between 0 and 100),
  discussion_feedback     text,
  code_submitted          text,
  date                    date not null default current_date
);

-- ============================================================
-- HINTS LOG
-- ============================================================
create table if not exists hints_log (
  id                    uuid primary key default gen_random_uuid(),
  session_id            uuid not null references sessions(id),
  problem_id            uuid not null references problems(id),
  hint_index            int not null,
  requested_at_seconds  int not null,
  created_at            timestamp with time zone default now()
);
