-- Personal calendar subscriptions (2026-12-07): each person gets one secret
-- link to subscribe to the calendar on the phone (iPhone, Android, Google,
-- Outlook). The link is HMAC(person, version) — nothing secret is stored, so
-- the app can show it again on another device; "gerar novo link" bumps the
-- version and every old link stops working at once.

create table if not exists calendar_feeds (
  person_id uuid primary key references people (id) on delete cascade,
  version int not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  rotated_at timestamptz,
  last_used_at timestamptz
);

-- Deny-all: only the Edge Functions (service_role) read and write.
alter table calendar_feeds enable row level security;
