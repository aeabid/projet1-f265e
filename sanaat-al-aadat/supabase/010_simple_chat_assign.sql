-- تبسيط: تسجيل الصلوات صلاةً صلاة في المسار، محادثة المرافق، ومهام إضافية لتلميذ بعينه

-- الصلوات المنجزة في اليوم (0 الصبح … 4 العشاء)؛ value = عددها
alter table public.track_days add column if not exists items smallint[]
  check (items is null or array_length(items, 1) <= 10);

-- ========== محادثة المرافق ==========
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  member_id bigint not null references public.members (id) on delete cascade,
  from_admin boolean not null default false,
  sender uuid default auth.uid(),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists messages_member_idx on public.messages (member_id, created_at);
alter table public.messages enable row level security;

create policy "messages read own or admin" on public.messages for select to authenticated
  using ((select public.owns_member(member_id)) or (select public.is_admin()));
create policy "messages insert" on public.messages for insert to authenticated
  with check ((select public.is_admin()) or ((select public.owns_member(member_id)) and (select public.is_approved())));

-- المرسِل يُحدَّد في الخادم: رسالة المشرف from_admin
create or replace function public.message_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.from_admin := coalesce((select is_admin from public.profiles where id = auth.uid()), false);
  new.sender := auth.uid();
  new.read_at := null;
  new.created_at := now();
  return new;
end $$;
revoke execute on function public.message_guard() from public, anon, authenticated;
drop trigger if exists messages_guard on public.messages;
create trigger messages_guard before insert on public.messages for each row execute function public.message_guard();

-- قراءة الرسائل: المشرف يقرأ رسائل التلميذ، والتلميذ يقرأ رسائل المشرف
create or replace function public.mark_read(p_member bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_admin() then
    update public.messages set read_at = now() where member_id = p_member and not from_admin and read_at is null;
  elsif public.owns_member(p_member) then
    update public.messages set read_at = now() where member_id = p_member and from_admin and read_at is null;
  end if;
end $$;
revoke execute on function public.mark_read(bigint) from public, anon;
grant execute on function public.mark_read(bigint) to authenticated;

-- صندوق المشرف: كل تلميذ مقبول، آخر رسالة، وعدد غير المقروء
create or replace function public.chat_inbox()
returns table (member_id bigint, name text, avatar_url text, last_body text, last_at timestamptz, last_from_admin boolean, unread integer)
language sql stable security definer set search_path = '' as $$
  select m.id, m.name, m.avatar_url, l.body, l.created_at, l.from_admin,
    (select count(*)::int from public.messages x where x.member_id = m.id and not x.from_admin and x.read_at is null)
  from public.members m
  join public.profiles p on p.id = m.account_id and p.status = 'approved' and not p.is_admin
  left join lateral (select body, created_at, from_admin from public.messages x where x.member_id = m.id order by created_at desc limit 1) l on true
  where public.is_admin()
  order by l.created_at desc nulls last, m.name
$$;
revoke execute on function public.chat_inbox() from public, anon;
grant execute on function public.chat_inbox() to authenticated;

-- ========== مهام إضافية لتلميذ بعينه (member_id فارغ = للجميع) ==========
alter table public.challenges add column if not exists member_id bigint references public.members (id) on delete cascade;
alter policy "challenges read" on public.challenges using (
  (active and (select public.is_approved()) and (member_id is null or (select public.owns_member(member_id))))
  or (select public.is_admin())
);
alter policy "logs2 insert" on public.habit_logs with check (
  day <= public.today_tn()
  and (select public.is_approved())
  and exists (select 1 from public.challenges c where c.id = habit_logs.challenge_id and c.active
              and habit_logs.day >= c.start_date and (c.end_date is null or habit_logs.day <= c.end_date)
              and habit_logs.item < coalesce(array_length(c.items, 1), 1)
              and (c.member_id is null or c.member_id = habit_logs.member_id)
              and (c.kind = 'daily' or not public.once_done(habit_logs.member_id, habit_logs.challenge_id)))
  and ((select public.owns_member(habit_logs.member_id)) or (select public.is_admin()))
);
