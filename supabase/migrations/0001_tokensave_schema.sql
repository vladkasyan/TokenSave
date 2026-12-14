-- TokenSave PostgreSQL + Supabase RLS Schema

create extension if not exists "pgcrypto";

create table if not exists public.users (
  id text primary key default encode(gen_random_bytes(12), 'hex'),
  email text unique not null,
  name text,
  password_hash text,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  stripe_customer_id text,
  stripe_subscription_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.projects (
  id text primary key default encode(gen_random_bytes(12), 'hex'),
  user_id text not null references public.users(id) on delete cascade,
  name text not null,
  slug text not null,
  encrypted_provider_key text,
  default_provider text not null default 'openai',
  monthly_request_limit integer not null default 10000,
  created_at timestamptz not null default now(),
  unique(user_id, slug)
);

create index if not exists idx_projects_user_id on public.projects(user_id);

create table if not exists public.api_keys (
  id text primary key default encode(gen_random_bytes(12), 'hex'),
  project_id text not null references public.projects(id) on delete cascade,
  name text not null,
  key_prefix text not null,
  key_hash text unique not null,
  raw_key_preview text not null,
  is_active boolean not null default true,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_api_keys_project_id on public.api_keys(project_id);

create table if not exists public.request_logs (
  id text primary key default encode(gen_random_bytes(12), 'hex'),
  project_id text not null references public.projects(id) on delete cascade,
  api_key_id text references public.api_keys(id) on delete set null,
  model text not null,
  provider text not null,
  optimization_tag text not null default 'untagged',
  baseline_tokens integer not null,
  actual_prompt_tokens integer not null,
  completion_tokens integer not null,
  tokens_saved integer not null,
  compression_ratio double precision not null,
  baseline_cost_usd double precision not null,
  actual_cost_usd double precision not null,
  usd_saved double precision not null,
  latency_ms integer not null,
  proxy_overhead_ms integer not null,
  is_streaming boolean not null default false,
  status_code integer not null default 200,
  created_at timestamptz not null default now()
);

create index if not exists idx_request_logs_project_created on public.request_logs(project_id, created_at desc);
create index if not exists idx_request_logs_project_tag on public.request_logs(project_id, optimization_tag);

create table if not exists public.model_pricing (
  id text primary key default encode(gen_random_bytes(12), 'hex'),
  model_pattern text unique not null,
  display_name text not null,
  provider text not null,
  input_cost_per_1m double precision not null,
  output_cost_per_1m double precision not null,
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.users enable row level security;
alter table public.projects enable row level security;
alter table public.api_keys enable row level security;
alter table public.request_logs enable row level security;
alter table public.model_pricing enable row level security;

-- Owner policies (Supabase Auth uid() matches users.id)
drop policy if exists "Users can view own record" on public.users;
create policy "Users can view own record"
  on public.users for select
  using (auth.uid()::text = id);

drop policy if exists "Users can update own record" on public.users;
create policy "Users can update own record"
  on public.users for update
  using (auth.uid()::text = id);

drop policy if exists "Users can manage own projects" on public.projects;
create policy "Users can manage own projects"
  on public.projects for all
  using (auth.uid()::text = user_id)
  with check (auth.uid()::text = user_id);

drop policy if exists "Users can manage api keys for own projects" on public.api_keys;
create policy "Users can manage api keys for own projects"
  on public.api_keys for all
  using (
    exists (
      select 1 from public.projects p
      where p.id = api_keys.project_id and p.user_id = auth.uid()::text
    )
  )
  with check (
    exists (
      select 1 from public.projects p
      where p.id = api_keys.project_id and p.user_id = auth.uid()::text
    )
  );

drop policy if exists "Users can read request logs for own projects" on public.request_logs;
create policy "Users can read request logs for own projects"
  on public.request_logs for select
  using (
    exists (
      select 1 from public.projects p
      where p.id = request_logs.project_id and p.user_id = auth.uid()::text
    )
  );

drop policy if exists "Anyone authenticated can read model pricing" on public.model_pricing;
create policy "Anyone authenticated can read model pricing"
  on public.model_pricing for select
  using (true);

-- Seed built-in model pricing catalog (idempotent upsert)
insert into public.model_pricing (model_pattern, display_name, provider, input_cost_per_1m, output_cost_per_1m)
values
  ('gpt-4o', 'GPT-4o', 'openai', 2.5, 10.0),
  ('gpt-4o-mini', 'GPT-4o mini', 'openai', 0.15, 0.6),
  ('gpt-4.1', 'GPT-4.1', 'openai', 2.0, 8.0),
  ('gpt-4.1-mini', 'GPT-4.1 mini', 'openai', 0.4, 1.6),
  ('o3-mini', 'o3-mini', 'openai', 1.1, 4.4),
  ('claude-3-7-sonnet-latest', 'Claude 3.7 Sonnet', 'anthropic', 3.0, 15.0),
  ('claude-3-5-sonnet-latest', 'Claude 3.5 Sonnet', 'anthropic', 3.0, 15.0),
  ('claude-3-5-haiku-latest', 'Claude 3.5 Haiku', 'anthropic', 0.8, 4.0),
  ('claude-opus-4', 'Claude Opus 4', 'anthropic', 15.0, 75.0),
  ('deepseek-chat', 'DeepSeek V3', 'deepseek', 0.27, 1.1),
  ('deepseek-reasoner', 'DeepSeek R1', 'deepseek', 0.55, 2.19),
  ('gemini-2.5-pro', 'Gemini 2.5 Pro', 'google', 1.25, 10.0),
  ('gemini-2.5-flash', 'Gemini 2.5 Flash', 'google', 0.15, 0.6)
on conflict (model_pattern) do update set
  display_name = excluded.display_name,
  provider = excluded.provider,
  input_cost_per_1m = excluded.input_cost_per_1m,
  output_cost_per_1m = excluded.output_cost_per_1m,
  updated_at = now();
