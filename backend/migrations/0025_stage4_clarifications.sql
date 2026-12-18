create table stage4_clarifications (
    id uuid primary key,
    grant_id uuid not null references stage4_grants(id) on delete cascade,
    question text not null check (char_length(question) between 1 and 1000),
    response text check (response is null or char_length(response) between 1 and 2000),
    status text not null default 'PENDING' check (status in ('PENDING','ANSWERED','DECLINED')),
    created_at timestamptz not null default now(),
    responded_at timestamptz
);
create index stage4_clarifications_grant_idx on stage4_clarifications(grant_id, created_at desc);
