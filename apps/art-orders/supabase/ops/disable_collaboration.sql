-- Disable the collaboration feature after reverting the candidate frontend.
-- Data and the legacy artwork workflow stay available to their existing owners.
begin;
revoke select on public.guild_groups, public.guild_group_members, public.guild_roster_review,
    public.guild_work_orders, public.guild_handoff_templates from authenticated;
revoke execute on function public.guild_advance_work_order(bigint,text,text),
    public.guild_save_work_order(bigint,text,text,text,text) from authenticated;
commit;
