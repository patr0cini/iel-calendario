-- Event notifications by email (2026-12-08): when an event is created, changed,
-- cancelled or deleted, whoever edits it may notify the ministry's members
-- (all or some). One row per person per notification, so the next edit can
-- pre-select who was told before. The title is kept because the event may be
-- deleted later.

create table if not exists event_notifications (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references events (id) on delete set null,
  event_title text not null,
  person_id uuid references people (id) on delete set null,
  kind text not null check (kind in ('novo', 'alterado', 'cancelado', 'apagado')),
  sent_by uuid references people (id) on delete set null,
  sent_at timestamptz not null default now()
);
create index if not exists event_notifications_event_idx on event_notifications (event_id);

-- Deny-all: only the Edge Functions (service_role) read and write.
alter table event_notifications enable row level security;
