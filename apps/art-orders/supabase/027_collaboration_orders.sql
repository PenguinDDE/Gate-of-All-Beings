begin;
create table public.guild_groups (
    name text primary key check (length(btrim(name)) > 0),
    organization_status text not null
);
create table public.guild_group_members (
    group_name text references public.guild_groups(name),
    guild_user_id uuid references public.guild_account_links(guild_user_id) on delete cascade,
    is_lead boolean not null default false,
    primary key (group_name, guild_user_id)
);
create table public.guild_roster_review (
    roster_id text primary key,
    display_name text not null,
    suggested_group text not null,
    verification text not null
);
create table public.guild_work_orders (
    id bigint generated always as identity primary key,
    source_key text unique,
    source_group text references public.guild_groups(name),
    target_group text references public.guild_groups(name),
    title text not null check (length(btrim(title)) > 0),
    acceptance text not null default '',
    deliverable text not null default '',
    review_note text not null default '',
    status text not null default 'draft' check (status in ('draft', 'ready', 'active', 'review', 'done'))
);
create table public.guild_handoff_templates (
    id text primary key,
    title text not null,
    route text not null,
    deliverable text not null
);

alter table public.guild_groups enable row level security;
alter table public.guild_group_members enable row level security;
alter table public.guild_roster_review enable row level security;
alter table public.guild_work_orders enable row level security;
alter table public.guild_handoff_templates enable row level security;
revoke all on public.guild_groups, public.guild_group_members, public.guild_roster_review,
    public.guild_work_orders, public.guild_handoff_templates from public, anon, authenticated;
grant select on public.guild_groups, public.guild_group_members, public.guild_roster_review,
    public.guild_work_orders, public.guild_handoff_templates to authenticated;
grant all on public.guild_groups, public.guild_group_members, public.guild_roster_review,
    public.guild_work_orders, public.guild_handoff_templates to service_role;
grant usage, select on sequence public.guild_work_orders_id_seq to service_role;

create policy groups_read on public.guild_groups for select to authenticated using (
    public.guild_admin() or exists (select 1 from public.guild_group_members where guild_user_id = auth.uid())
);
create policy templates_read on public.guild_handoff_templates for select to authenticated using (
    public.guild_admin() or exists (select 1 from public.guild_group_members where guild_user_id = auth.uid())
);
create policy memberships_read on public.guild_group_members for select to authenticated using (
    guild_user_id = auth.uid() or public.guild_admin()
);
create policy roster_review_admin on public.guild_roster_review for select to authenticated
    using (public.guild_admin());
create policy work_orders_read on public.guild_work_orders for select to authenticated using (
    public.guild_admin() or (
        status <> 'draft' and exists (
            select 1 from public.guild_group_members m
            where m.guild_user_id = auth.uid() and m.group_name in (source_group, target_group)
        )
    )
);

create function public.guild_advance_work_order(p_id bigint, p_status text, p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
    order_row public.guild_work_orders;
    expected_group text;
begin
    if auth.uid() is null then raise exception '需要登录工单账号'; end if;
    select * into order_row from public.guild_work_orders where id = p_id for update;
    if order_row.id is null then raise exception '工单不可操作'; end if;
    expected_group := case
        when (order_row.status, p_status) in (('ready','active'), ('active','review'))
            then order_row.target_group
        when (order_row.status, p_status) in (('review','done'), ('review','active'))
            then order_row.source_group
    end;
    if (order_row.status, p_status) = ('draft','ready') and public.guild_admin() then
        if order_row.source_group is null or order_row.target_group is null
            or length(btrim(order_row.acceptance)) = 0
            or exists (
                select 1 from (values (order_row.source_group), (order_row.target_group)) g(name)
                where not exists (
                    select 1 from public.guild_group_members m
                    where m.group_name = g.name and m.is_lead
                )
            )
        then raise exception '请先确认制作组、交接组、负责人和验收条件'; end if;
    elsif expected_group is null or not exists (
        select 1 from public.guild_group_members
        where group_name = expected_group and guild_user_id = auth.uid() and is_lead
    ) then
        raise exception '工单不可操作';
    end if;
    if ((order_row.status, p_status) in (('active','review'), ('review','active')))
        and length(btrim(coalesce(p_note, ''))) = 0 then
        raise exception '请填写交付内容或退回原因';
    end if;
    update public.guild_work_orders
        set status = p_status,
            deliverable = case when p_status = 'review' then btrim(p_note) else deliverable end,
            review_note = case when order_row.status = 'review' then coalesce(btrim(p_note), '') else review_note end
        where id = p_id;
end;
$$;
revoke all on function public.guild_advance_work_order(bigint,text,text) from public, anon;
grant execute on function public.guild_advance_work_order(bigint,text,text) to authenticated;
create function public.guild_save_work_order(p_id bigint, p_title text, p_source text, p_target text, p_acceptance text)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not public.guild_admin() then raise exception '需要工单管理员权限'; end if;
    if p_id is null then
        insert into public.guild_work_orders(title, source_group, target_group, acceptance)
            values (p_title, p_source, p_target, p_acceptance);
    else
        update public.guild_work_orders
            set title = p_title, source_group = p_source, target_group = p_target, acceptance = p_acceptance
            where id = p_id and status = 'draft';
        if not found then raise exception '仅可编辑草稿'; end if;
    end if;
end;
$$;
revoke all on function public.guild_save_work_order(bigint,text,text,text,text) from public, anon;
grant execute on function public.guild_save_work_order(bigint,text,text,text,text) to authenticated;
commit;
