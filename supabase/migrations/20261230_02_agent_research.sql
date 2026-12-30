-- Researched answers of the Instagram agent: one row per spec question that needed the web. Also used for the daily limit and to reuse an answer for free.
-- Safe to run twice.
create table if not exists public.agent_research (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  chat_key     text not null,
  question     text not null,          -- in English, written by the agent
  question_key text not null,          -- the same question in any word order
  fallback     text not null,          -- the normal answer, sent when the research is late or fails
  reply        text,                   -- the researched answer
  handover     boolean not null default false,
  note         text,                   -- why it failed
  usage        text,                   -- searches and tokens, to follow the cost
  delivered    boolean not null default false
);
create index if not exists agent_research_chat_idx on public.agent_research (chat_key, created_at desc);
create index if not exists agent_research_key_idx on public.agent_research (question_key, created_at desc);
alter table public.agent_research enable row level security; -- no policies: only the server can read or write
