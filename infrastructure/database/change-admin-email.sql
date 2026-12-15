-- Changes the login email of the one owner account. Password, role and history stay the same.
-- It stops and changes nothing if there is not exactly one owner, or if the new email is already used.
do $$
declare
  new_email text := 'official@justicearena.org';
  owner_id text;
  n int;
begin
  select count(distinct u.id), min(u.id) into n, owner_id
  from arena.users u join arena.user_roles r on r.user_id = u.id
  where r.role_id = 'super_admin' and r.tournament_id is null and u.is_active;
  if n <> 1 then raise exception 'Nothing changed: found % owner accounts, expected 1', n; end if;
  if exists (select 1 from arena.users where email = new_email and id <> owner_id) then
    raise exception 'Nothing changed: % already has an account', new_email;
  end if;
  update arena.users set email = new_email, updated_at = now() where id = owner_id;
  -- Reset links already sent to the old address stop working.
  update arena.action_tokens set used_at = now() where user_id = owner_id and used_at is null;
  insert into arena.audit_logs (actor_type, action, entity, entity_id, summary)
  values ('system', 'auth.staff_email_changed', 'user', owner_id, 'Owner login email changed');
end $$;

select u.email, u.is_active, u.password_hash is not null as has_password, string_agg(r.role_id, ', ') as roles
from arena.users u left join arena.user_roles r on r.user_id = u.id
group by u.id order by u.created_at;
