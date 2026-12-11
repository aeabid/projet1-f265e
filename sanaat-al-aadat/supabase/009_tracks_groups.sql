-- المسارات الفردية (حصن النور للصلاة، بستان القرآن) والتحديات الجماعية (تحدي البقرة، التفسير…)

-- ========== المسار الفردي: موسم يحدّده المشرف ==========
create table if not exists public.tracks (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('prayer', 'quran')),
  title text not null check (char_length(title) between 1 and 80),
  icon text check (char_length(icon) <= 16),
  description text check (char_length(description) <= 500),
  start_date date not null default public.today_tn(),
  weeks integer not null default 10 check (weeks between 1 and 52),
  goal_days integer not null default 4 check (goal_days between 1 and 7),
  mode text not null default 'tap' check (mode in ('tap', 'count')),
  unit text check (char_length(unit) <= 20),
  default_min text check (char_length(default_min) <= 120),
  default_goal text check (char_length(default_goal) <= 120),
  default_min_value numeric check (default_min_value >= 0),
  default_goal_value numeric check (default_goal_value >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- خطة كل مشارك: الحد الأدنى والهدف، ومستواه (يرفعه المشرف خطوة بخطوة؛ كل رفع سطر جديد من تاريخه)
create table if not exists public.track_plans (
  id bigint generated always as identity primary key,
  track_id bigint not null references public.tracks (id) on delete cascade,
  member_id bigint not null references public.members (id) on delete cascade,
  level integer not null default 1 check (level between 1 and 100),
  min_label text not null check (char_length(min_label) between 1 and 120),
  goal_label text not null check (char_length(goal_label) between 1 and 120),
  min_value numeric check (min_value >= 0),
  goal_value numeric check (goal_value >= 0),
  from_day date not null default public.today_tn(),
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  unique (track_id, member_id, from_day)
);
create index if not exists track_plans_member_idx on public.track_plans (member_id);

-- التسجيل المسائي: يوم هدف، حد أدنى، تحت الحد الأدنى، أو معذور (يصادق عليه المشرف)
create table if not exists public.track_days (
  track_id bigint not null references public.tracks (id) on delete cascade,
  member_id bigint not null references public.members (id) on delete cascade,
  day date not null,
  status text not null check (status in ('goal', 'min', 'below', 'excused')),
  value numeric check (value is null or (value >= 0 and value <= 1000)),
  note text check (char_length(note) <= 300),
  excuse_ok boolean,
  repaired_on date,
  recorded_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (track_id, member_id, day)
);

alter table public.tracks enable row level security;
alter table public.track_plans enable row level security;
alter table public.track_days enable row level security;

create or replace function public.track_enrolled(p_track bigint, p_member bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.track_plans where track_id = p_track and member_id = p_member)
$$;
revoke execute on function public.track_enrolled(bigint, bigint) from public, anon;
grant execute on function public.track_enrolled(bigint, bigint) to authenticated;

create policy "tracks read" on public.tracks for select to authenticated using ((select public.is_approved()));
create policy "tracks admin insert" on public.tracks for insert to authenticated with check ((select public.is_admin()));
create policy "tracks admin update" on public.tracks for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "tracks admin delete" on public.tracks for delete to authenticated using ((select public.is_admin()));

create policy "plans read own or admin" on public.track_plans for select to authenticated
  using ((select public.owns_member(member_id)) or (select public.is_admin()));
create policy "plans admin insert" on public.track_plans for insert to authenticated with check ((select public.is_admin()));
create policy "plans admin update" on public.track_plans for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "plans admin delete" on public.track_plans for delete to authenticated using ((select public.is_admin()));

-- المشارك: اليوم وأمس فقط، داخل الموسم، إن كان مسجّلًا في المسار؛ المشرف: كل شيء
create policy "days read own or admin" on public.track_days for select to authenticated
  using ((select public.owns_member(member_id)) or (select public.is_admin()));
create policy "days insert" on public.track_days for insert to authenticated with check (
  (select public.is_admin()) or (
    (select public.owns_member(member_id)) and (select public.is_approved())
    and public.track_enrolled(track_id, member_id)
    and day <= public.today_tn() and day >= public.today_tn() - 1
    and exists (select 1 from public.tracks t where t.id = track_id and t.active
                and day between t.start_date and t.start_date + t.weeks * 7 - 1)
  )
);
-- التعديل حتى يومين (للإصلاح)، والحارس يمنع تغيير حالة يوم قديم
create policy "days update" on public.track_days for update to authenticated
  using ((select public.is_admin()) or ((select public.owns_member(member_id)) and day >= public.today_tn() - 2))
  with check ((select public.is_admin()) or ((select public.owns_member(member_id)) and day >= public.today_tn() - 2));
create policy "days delete" on public.track_days for delete to authenticated
  using ((select public.is_admin()) or ((select public.owns_member(member_id)) and day >= public.today_tn() - 1 and repaired_on is null));

-- الحارس: المصادقة على العذر للمشرف فقط، الإصلاح مرة في الأسبوع خلال اليومين التاليين بيوم هدف
create or replace function public.track_day_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  adm boolean := coalesce((select is_admin from public.profiles where id = auth.uid()), false);
  t public.tracks;
  wk integer;
begin
  new.updated_at := now();
  if new.status <> 'below' then new.repaired_on := null; end if;
  if adm then return new; end if;
  if tg_op = 'INSERT' then
    new.excuse_ok := null;
    new.recorded_by := auth.uid();
  else
    if new.status is distinct from old.status or new.value is distinct from old.value then
      if new.day < public.today_tn() - 1 then raise exception 'انتهى وقت تعديل هذا اليوم' using errcode = '42501'; end if;
      new.excuse_ok := null;
    elsif new.excuse_ok is distinct from old.excuse_ok then
      raise exception 'المصادقة للمشرف' using errcode = '42501';
    end if;
  end if;
  if new.repaired_on is not null and (tg_op = 'INSERT' or new.repaired_on is distinct from old.repaired_on) then
    select * into t from public.tracks where id = new.track_id;
    if new.repaired_on < new.day + 1 or new.repaired_on > new.day + 2 or new.repaired_on > public.today_tn() then
      raise exception 'الإصلاح خلال اليومين التاليين فقط' using errcode = '42501';
    end if;
    if not exists (select 1 from public.track_days d where d.track_id = new.track_id and d.member_id = new.member_id
                   and d.day = new.repaired_on and d.status = 'goal') then
      raise exception 'الإصلاح يحتاج يوم هدف' using errcode = '42501';
    end if;
    wk := (new.day - t.start_date) / 7;
    if exists (select 1 from public.track_days d where d.track_id = new.track_id and d.member_id = new.member_id
               and d.repaired_on is not null and d.day <> new.day and (d.day - t.start_date) / 7 = wk) then
      raise exception 'الإصلاح مرة واحدة في الأسبوع' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.track_day_guard() from public, anon, authenticated;
drop trigger if exists track_days_guard on public.track_days;
create trigger track_days_guard before insert or update on public.track_days for each row execute function public.track_day_guard();

-- حساب الموسم لمشارك (نظام حصن النور):
-- الأحجار: يوم هدف (أو معذور مصادَق) +10، يوم حد أدنى (أو مُصلَح) +5
-- الدرع: يغطّي أول يوم تحت الحد الأدنى في كل أسبوع؛ الرجّة: كل يوم آخر −10 ولا يُضاء النور
-- النور: أسبوع منتهٍ بـ goal_days أيام هدف فأكثر ودون رجّة: +10 × رقم المرتبة؛ ⏳ ينتظر إن بقي إصلاح ممكن أو عذر غير مصادَق
-- لا تنزل نقاط الأسبوع عن 0؛ اليوم غير المسجَّل بعد أمس = تحت الحد الأدنى
create or replace function public.track_calc(p_track bigint, p_member bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.tracks;
  td date := public.today_tn();
  since date;
  ws date; we date; d date;
  r public.track_days;
  st text; kind text;
  goal int; mn int; bel int; cov int; rep int; shk int;
  pend boolean; shield boolean; rep_used boolean; repairable boolean;
  lit int := 0; total int := 0; below_all int := 0; goal_all int := 0;
  stones int; bonus int; wt int; light text;
  weeks jsonb := '[]'::jsonb; cells jsonb;
begin
  select * into t from public.tracks where id = p_track;
  if not found then return null; end if;
  select min(from_day) into since from public.track_plans where track_id = p_track and member_id = p_member;
  if since is null then return null; end if;
  for w in 0 .. t.weeks - 1 loop
    ws := t.start_date + 7 * w;
    we := ws + 6;
    exit when ws > td;
    goal := 0; mn := 0; bel := 0; cov := 0; rep := 0; shk := 0;
    pend := false; shield := false; cells := '[]'::jsonb;
    rep_used := exists (
      select 1 from public.track_days x
      where x.track_id = p_track and x.member_id = p_member and x.day between ws and we
        and x.status = 'below' and x.repaired_on is not null
        and exists (select 1 from public.track_days g where g.track_id = p_track and g.member_id = p_member
                    and g.day = x.repaired_on and g.status = 'goal'));
    for i in 0 .. 6 loop
      d := ws + i;
      if d > td then
        cells := cells || jsonb_build_array(jsonb_build_object('d', d, 'k', 'future'));
        continue;
      end if;
      if d < since then
        cells := cells || jsonb_build_array(jsonb_build_object('d', d, 'k', 'none'));
        continue;
      end if;
      select * into r from public.track_days x where x.track_id = p_track and x.member_id = p_member and x.day = d;
      if not found then
        r := null;
        st := case when d < td - 1 then 'missing' else 'open' end;
      else
        st := r.status;
      end if;
      if st = 'excused' and r.excuse_ok is null then
        kind := 'excused_wait'; pend := true;
      elsif st = 'goal' or (st = 'excused' and r.excuse_ok) then
        kind := case when st = 'goal' then 'goal' else 'excused' end; goal := goal + 1;
      elsif st = 'min' then
        kind := 'min'; mn := mn + 1;
      elsif st = 'open' then
        kind := 'open';
      else
        -- تحت الحد الأدنى (أو غير مسجَّل، أو عذر مرفوض)
        bel := bel + 1;
        if st = 'below' and r.repaired_on is not null
           and exists (select 1 from public.track_days g where g.track_id = p_track and g.member_id = p_member
                       and g.day = r.repaired_on and g.status = 'goal') then
          kind := 'repaired'; mn := mn + 1; rep := rep + 1;
        elsif not shield then
          kind := case when st = 'missing' then 'missing_shield' else 'shield' end; shield := true; cov := cov + 1;
        else
          kind := case when st = 'missing' then 'missing_shake' else 'shake' end; shk := shk + 1;
          repairable := st = 'below' and not rep_used and d >= td - 2;
          if repairable then pend := true; end if;
        end if;
      end if;
      cells := cells || jsonb_build_array(jsonb_build_object('d', d, 'k', kind, 'v', r.value, 'n', r.note));
    end loop;
    if we >= td then
      light := 'building';
    elsif pend then
      light := 'pending';
    elsif goal >= t.goal_days and shk = 0 then
      light := 'lit';
    else
      light := 'off';
    end if;
    bonus := 0;
    if light = 'lit' then lit := lit + 1; bonus := 10 * lit; end if;
    stones := goal * 10 + mn * 5;
    wt := greatest(0, stones + bonus - 10 * shk);
    total := total + wt;
    below_all := below_all + bel;
    goal_all := goal_all + goal;
    weeks := weeks || jsonb_build_array(jsonb_build_object(
      'w', w + 1, 'from', ws, 'to', we, 'goal', goal, 'min', mn, 'below', bel, 'covered', cov, 'repaired', rep,
      'shakes', shk, 'stones', stones, 'bonus', bonus, 'total', wt, 'light', light, 'rep_used', rep_used, 'cells', cells));
  end loop;
  return jsonb_build_object('points', total, 'below', below_all, 'lit', lit, 'goal_days', goal_all, 'since', since, 'weeks', weeks);
end $$;
revoke execute on function public.track_calc(bigint, bigint) from public, anon, authenticated;

-- ترتيب الموسم: النقاط، ثم أقل أيام تحت الحد الأدنى، ثم أعلى مرتبة نور. التفاصيل لصاحبها وللمشرف فقط
create or replace function public.track_board(p_track bigint)
returns table (member_id bigint, name text, avatar_url text, points integer, below integer, lit integer, is_mine boolean, detail jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_approved() then return; end if;
  return query
    select m.id, m.name, m.avatar_url, (c.v ->> 'points')::int, (c.v ->> 'below')::int, (c.v ->> 'lit')::int,
      m.account_id = auth.uid(),
      case when m.account_id = auth.uid() or public.is_admin() then c.v else null end
    from (select distinct p.member_id from public.track_plans p where p.track_id = p_track) e
    join public.members m on m.id = e.member_id
    join public.profiles pr on pr.id = m.account_id and (pr.status = 'approved' or pr.is_admin)
    cross join lateral (select public.track_calc(p_track, m.id) as v) c
    order by 4 desc, 5 asc, 6 desc, 2;
end $$;
revoke execute on function public.track_board(bigint) from public, anon;
grant execute on function public.track_board(bigint) to authenticated;

-- ========== التحديات الجماعية: تحدي البقرة، التفسير… ==========
create table if not exists public.group_challenges (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 80),
  icon text check (char_length(icon) <= 16),
  description text check (char_length(description) <= 500),
  unit text not null default 'صفحة' check (char_length(unit) between 1 and 20),
  target numeric not null check (target > 0 and target <= 100000),
  start_date date not null default public.today_tn(),
  end_date date,
  teams text[] check (teams is null or array_length(teams, 1) <= 12),
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create table if not exists public.group_members (
  challenge_id bigint not null references public.group_challenges (id) on delete cascade,
  member_id bigint not null references public.members (id) on delete cascade,
  team text check (char_length(team) <= 40),
  joined_at timestamptz not null default now(),
  primary key (challenge_id, member_id)
);
create table if not exists public.group_logs (
  id bigint generated always as identity primary key,
  challenge_id bigint not null,
  member_id bigint not null,
  day date not null default public.today_tn(),
  amount numeric not null check (amount > 0 and amount <= 1000),
  note text check (char_length(note) <= 300),
  recorded_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (challenge_id, member_id) references public.group_members (challenge_id, member_id) on delete cascade
);
create index if not exists group_logs_idx on public.group_logs (challenge_id, member_id);

alter table public.group_challenges enable row level security;
alter table public.group_members enable row level security;
alter table public.group_logs enable row level security;

create policy "groups read" on public.group_challenges for select to authenticated using ((select public.is_approved()));
create policy "groups admin insert" on public.group_challenges for insert to authenticated with check ((select public.is_admin()));
create policy "groups admin update" on public.group_challenges for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "groups admin delete" on public.group_challenges for delete to authenticated using ((select public.is_admin()));

create policy "gmembers read own or admin" on public.group_members for select to authenticated
  using ((select public.owns_member(member_id)) or (select public.is_admin()));
create policy "gmembers join" on public.group_members for insert to authenticated with check (
  (select public.is_admin()) or (
    (select public.owns_member(member_id)) and (select public.is_approved())
    and exists (select 1 from public.group_challenges g where g.id = challenge_id and g.active
                and (g.end_date is null or g.end_date >= public.today_tn())
                and (team is null or team = any (g.teams)))
  )
);
create policy "gmembers admin update" on public.group_members for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "gmembers leave" on public.group_members for delete to authenticated
  using ((select public.owns_member(member_id)) or (select public.is_admin()));

create policy "glogs read own or admin" on public.group_logs for select to authenticated
  using ((select public.owns_member(member_id)) or (select public.is_admin()));
create policy "glogs insert" on public.group_logs for insert to authenticated with check (
  (select public.is_admin()) or (
    (select public.owns_member(member_id)) and (select public.is_approved())
    and day <= public.today_tn() and day >= public.today_tn() - 1
    and exists (select 1 from public.group_challenges g where g.id = challenge_id and g.active
                and day >= g.start_date and (g.end_date is null or day <= g.end_date))
  )
);
create policy "glogs delete" on public.group_logs for delete to authenticated
  using ((select public.is_admin()) or ((select public.owns_member(member_id)) and day >= public.today_tn() - 1));

-- ترتيب التحدّي الجماعي: المجموع (حتى الهدف)، ثم الأسبق إلى إتمامه
create or replace function public.group_board(p_challenge bigint)
returns table (member_id bigint, name text, avatar_url text, team text, total numeric, days integer,
               finished_at timestamptz, is_mine boolean)
language sql stable security definer set search_path = '' as $$
  select m.id, m.name, m.avatar_url, gm.team,
    least(coalesce((select sum(l.amount) from public.group_logs l where l.challenge_id = p_challenge and l.member_id = m.id), 0), g.target),
    (select count(distinct l.day)::int from public.group_logs l where l.challenge_id = p_challenge and l.member_id = m.id),
    (select min(x.created_at) from (
       select l.created_at, sum(l.amount) over (order by l.created_at, l.id) as cum
       from public.group_logs l where l.challenge_id = p_challenge and l.member_id = m.id) x
     where x.cum >= g.target),
    m.account_id = auth.uid()
  from public.group_challenges g
  join public.group_members gm on gm.challenge_id = g.id
  join public.members m on m.id = gm.member_id
  join public.profiles pr on pr.id = m.account_id and (pr.status = 'approved' or pr.is_admin)
  where g.id = p_challenge and public.is_approved()
  order by 5 desc, 7 asc nulls last, 2
$$;
revoke execute on function public.group_board(bigint) from public, anon;
grant execute on function public.group_board(bigint) to authenticated;
