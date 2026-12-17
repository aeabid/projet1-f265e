-- الصلوات تُسجَّل صلاةً صلاة خلال اليوم: اليوم الجاري «قيد التسجيل» ولا يُعدّ تحت الحد الأدنى حتى ينتهي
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
