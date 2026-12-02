begin;
create table public.guild_account_links (
    guild_user_id uuid primary key references public.guild_profiles(id) on delete cascade,
    kind text not null check (kind in ('local', 'usso')),
    uid text not null check (length(btrim(uid)) > 0),
    linked_at timestamptz not null default now(),
    unique (kind, uid)
);
alter table public.guild_account_links enable row level security;
revoke all on public.guild_account_links from public, anon, authenticated;
grant select (guild_user_id) on public.guild_account_links to authenticated;
grant select, insert, update, delete on public.guild_account_links to service_role;
create policy guild_account_links_self on public.guild_account_links
    for select to authenticated using (guild_user_id = (select auth.uid()));
commit;
