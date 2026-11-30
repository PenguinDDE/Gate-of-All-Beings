-- Run only as an operator on the existing art-orders project.
-- Export to a private local CSV for reconciliation. Never commit the export.
select p.id as guild_user_id, btrim(u.email) as email
from public.guild_profiles p
join auth.users u on u.id = p.id
where u.email_confirmed_at is not null
  and nullif(btrim(u.email), '') is not null
  and (u.banned_until is null or u.banned_until <= now())
order by p.id;
