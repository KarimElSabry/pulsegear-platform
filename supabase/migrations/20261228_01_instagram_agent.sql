-- The Instagram sales agent that runs inside the website (replaces the Make scenario).
-- Safe to run more than once. Private: row level security on, no policies (only the server reads or writes).

create table if not exists public.agent_memory (
  chat_key text primary key,                -- the ManyChat contact id
  history text not null default '',         -- the last ~1500 characters of the chat
  handed_over_until timestamptz,            -- while set in the future, the AI stays quiet and only reassures
  updated_at timestamptz not null default now()
);

create table if not exists public.agent_leads (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  chat_key text, name text, instagram text,
  lead text, product text, budget text, summary text,
  handover boolean not null default false, reason text,
  message text, reply text, voice_ok boolean
);
create index if not exists agent_leads_created_idx on public.agent_leads (created_at desc);

-- Approved answers written by the owner (add rows in the Table Editor). The agent treats them as the most trusted source.
create table if not exists public.agent_answers (
  id bigint generated always as identity primary key,
  question text not null, answer text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.agent_memory enable row level security;
alter table public.agent_leads enable row level security;
alter table public.agent_answers enable row level security;
