-- أهداف واضحة لكل تلميذ: أيام الهدف في الأسبوع خاصة به، ونوافل (قيام الليل، الضحى…) بعدد في الأسبوع
-- البرامج الجماعية بالحصص (رابط تيليغرام/يوتيوب + حضرت/شاهدت)، ومهام لتلميذ أو أكثر، وأنواع مهام جديدة

alter table public.track_plans add column if not exists goal_days smallint check (goal_days between 1 and 7);
alter table public.track_plans add column if not exists nawafil jsonb not null default '[]'::jsonb
  check (jsonb_typeof(nawafil) = 'array' and jsonb_array_length(nawafil) <= 6);
alter table public.track_days add column if not exists extras text[] check (extras is null or cardinality(extras) <= 8);

-- النقاط: كل نافلة مسجّلة +2، وكل هدف نافلة أسبوعي مكتمل +10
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
  pl public.track_plans; gd int; nafl int; nafl_b int; nf jsonb; nafl_all int := 0; nw jsonb;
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
    -- خطة التلميذ السارية في هذا الأسبوع: أيام الهدف والنوافل
    select * into pl from public.track_plans p where p.track_id = p_track and p.member_id = p_member and p.from_day <= we
      order by p.from_day desc limit 1;
    gd := coalesce(pl.goal_days, t.goal_days);
    select coalesce(sum(coalesce(cardinality(x.extras), 0)), 0) into nafl from public.track_days x
      where x.track_id = p_track and x.member_id = p_member and x.day between greatest(ws, since) and least(we, td);
    nafl_b := 0; nw := '[]'::jsonb;
    for nf in select * from jsonb_array_elements(coalesce(pl.nawafil, '[]'::jsonb)) loop
      declare c int; begin
        select count(*) into c from public.track_days x where x.track_id = p_track and x.member_id = p_member
          and x.day between greatest(ws, since) and least(we, td) and (nf ->> 'n') = any (x.extras);
        if c >= coalesce((nf ->> 'w')::int, 1) then nafl_b := nafl_b + 10; end if;
        nw := nw || jsonb_build_array(jsonb_build_object('n', nf ->> 'n', 'w', coalesce((nf ->> 'w')::int, 1), 'c', c));
      end;
    end loop;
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
      elsif st = 'open' or (st = 'below' and d = td) then
        -- اليوم الجاري لم ينتهِ بعد: لا عقوبة حتى نهايته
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
      cells := cells || jsonb_build_array(jsonb_build_object('d', d, 'k', kind, 'v', r.value, 'n', r.note, 'x', cardinality(r.extras)));
    end loop;
    if we >= td then
      light := 'building';
    elsif pend then
      light := 'pending';
    elsif goal >= gd and shk = 0 then
      light := 'lit';
    else
      light := 'off';
    end if;
    bonus := 0;
    if light = 'lit' then lit := lit + 1; bonus := 10 * lit; end if;
    stones := goal * 10 + mn * 5;
    wt := greatest(0, stones + bonus + 2 * nafl + nafl_b - 10 * shk);
    nafl_all := nafl_all + nafl;
    total := total + wt;
    below_all := below_all + bel;
    goal_all := goal_all + goal;
    weeks := weeks || jsonb_build_array(jsonb_build_object(
      'w', w + 1, 'from', ws, 'to', we, 'goal', goal, 'min', mn, 'below', bel, 'covered', cov, 'repaired', rep,
      'shakes', shk, 'stones', stones, 'bonus', bonus, 'total', wt, 'light', light, 'gd', gd, 'nafl', nafl, 'nafl_bonus', nafl_b, 'nawafil', nw, 'rep_used', rep_used, 'cells', cells));
  end loop;
  return jsonb_build_object('points', total, 'below', below_all, 'lit', lit, 'goal_days', goal_all, 'nafl', nafl_all, 'since', since, 'weeks', weeks);
end $$;

revoke execute on function public.track_calc(bigint, bigint) from public, anon, authenticated;

-- ========== البرامج الجماعية بالحصص ==========
alter table public.group_challenges add column if not exists mode text not null default 'amount' check (mode in ('amount', 'sessions'));
alter table public.group_challenges add column if not exists link text check (char_length(link) <= 500);
create table if not exists public.group_sessions (
  id bigint generated always as identity primary key,
  challenge_id bigint not null references public.group_challenges (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  day date not null default public.today_tn(),
  link text check (char_length(link) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists group_sessions_idx on public.group_sessions (challenge_id, day);
alter table public.group_sessions enable row level security;
create policy "gsessions read" on public.group_sessions for select to authenticated using ((select public.is_approved()));
create policy "gsessions admin insert" on public.group_sessions for insert to authenticated with check ((select public.is_admin()));
create policy "gsessions admin update" on public.group_sessions for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "gsessions admin delete" on public.group_sessions for delete to authenticated using ((select public.is_admin()));

alter table public.group_logs add column if not exists session_id bigint references public.group_sessions (id) on delete cascade;
create unique index if not exists group_logs_session_uniq on public.group_logs (session_id, member_id) where session_id is not null;
-- الحضور: الحصة بدأت، ومرة واحدة لكل حصة
alter policy "glogs insert" on public.group_logs with check (
  (select public.is_admin()) or (
    (select public.owns_member(member_id)) and (select public.is_approved())
    and day <= public.today_tn() and day >= public.today_tn() - 1
    and exists (select 1 from public.group_challenges g where g.id = challenge_id and g.active
                and day >= g.start_date and (g.end_date is null or day <= g.end_date))
    and (session_id is null or (amount = 1 and exists (select 1 from public.group_sessions s
                where s.id = session_id and s.challenge_id = group_logs.challenge_id and s.day <= public.today_tn())))
  )
);
-- إلغاء الحضور مسموح ما دامت الحصة مسجّلة اليوم أو أمس
alter policy "glogs delete" on public.group_logs
  using ((select public.is_admin()) or ((select public.owns_member(member_id)) and day >= public.today_tn() - 1));

-- ========== مهام لتلميذ أو أكثر (فارغ = الجميع) ==========
alter table public.challenges add column if not exists member_ids bigint[];
update public.challenges set member_ids = array[member_id] where member_id is not null and member_ids is null;
alter policy "challenges read" on public.challenges using (
  (active and (select public.is_approved())
   and (member_ids is null or exists (select 1 from unnest(member_ids) x where public.owns_member(x))))
  or (select public.is_admin())
);
alter policy "logs2 insert" on public.habit_logs with check (
  day <= public.today_tn()
  and (select public.is_approved())
  and exists (select 1 from public.challenges c where c.id = habit_logs.challenge_id and c.active
              and habit_logs.day >= c.start_date and (c.end_date is null or habit_logs.day <= c.end_date)
              and habit_logs.item < coalesce(array_length(c.items, 1), 1)
              and (c.member_ids is null or habit_logs.member_id = any (c.member_ids))
              and (c.kind = 'daily' or not public.once_done(habit_logs.member_id, habit_logs.challenge_id)))
  and ((select public.owns_member(habit_logs.member_id)) or (select public.is_admin()))
);

-- أنواع جديدة: مقال/رابط، صيام
alter table public.challenges drop constraint if exists challenges_type_check;
alter table public.challenges add constraint challenges_type_check
  check (type in ('prayer', 'quran', 'adhkar', 'book', 'video', 'custom', 'quiz', 'submit', 'link', 'fast'));
