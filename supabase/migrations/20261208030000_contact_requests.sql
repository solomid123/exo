-- Backup copy of every website contact request (readable only by the project owner / service role).
create table if not exists public.contact_requests (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  company text,
  phone text,
  industry text,
  project text,
  message text not null,
  page text,
  emailed boolean not null default false,
  email_id text,
  email_error text
);

alter table public.contact_requests enable row level security;
-- No policies: the public API keys cannot read or write this table; only the send-contact function (service role) can.
revoke all on table public.contact_requests from anon, authenticated;
