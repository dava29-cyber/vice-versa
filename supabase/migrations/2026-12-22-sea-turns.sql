-- Sea Battle turns, as the game is played: a hit fires again, and so does sinking a ship.
-- The turn passes to the partner only on a miss; sinking the last ship ends the game.
-- The partner can't fire in between: the server keeps whose turn it is, under a row lock.
-- Safe to run more than once: it only replaces the function. Games in progress carry on under the new rule.

-- Fire at a cell of the other fleet. Returns what happened: {by, c, hit, sunk (cells or null)}.
create or replace function public.sea_fire(match uuid, cell int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m game_matches := public.game_row(match); me uuid := auth.uid(); opp uuid; fleet jsonb; s jsonb;
  before int[]; after int[]; cells int[]; hit boolean := false; sunk int[]; all_cells int[]; won boolean; mv jsonb; i int;
begin
  if m.game <> 'sea' then raise exception 'There are no ships in that game'; end if;
  if m.status <> 'active' then raise exception 'That game isn''t on'; end if;
  if m.turn is distinct from me then raise exception 'It''s not your turn' using errcode = '42501'; end if;
  if cell is null or cell < 0 or cell > 99 then raise exception 'That''s off the map'; end if;
  opp := case when me = m.created_by then m.opponent else m.created_by end;
  select array_agg((x->>'c')::int) into before from jsonb_array_elements(coalesce(m.state->'shots'->me::text, '[]'::jsonb)) x;
  before := coalesce(before, '{}');
  if cell = any(before) then raise exception 'You already fired there'; end if;
  after := before || cell;
  select ships into fleet from game_secrets where match_id = m.id and player = opp;
  all_cells := public.sea_cells(fleet);
  for s in select * from jsonb_array_elements(fleet) loop
    cells := '{}';
    for i in 0 .. (s->>'len')::int - 1 loop
      cells := cells || case when s->>'dir' = 'h' then (s->>'r')::int * 10 + (s->>'c')::int + i else ((s->>'r')::int + i) * 10 + (s->>'c')::int end;
    end loop;
    if cell = any(cells) then
      hit := true;
      if cells <@ after then sunk := cells; end if;
    end if;
  end loop;
  won := all_cells <@ after;
  mv := jsonb_build_object('by', me, 'c', cell, 'hit', hit, 'sunk', to_jsonb(sunk));
  update game_matches set
    state = jsonb_set(
      jsonb_set(state, array['shots', me::text],
        coalesce(state->'shots'->me::text, '[]'::jsonb) || jsonb_build_object('c', cell, 'hit', hit, 'sunk', sunk is not null)),
      array['sunk', me::text],
      coalesce(state->'sunk'->me::text, '[]'::jsonb) || case when sunk is null then '[]'::jsonb else jsonb_build_array(to_jsonb(sunk)) end),
    last_move = mv, seq = seq + 1,
    turn = case when won then null when hit then me else opp end,
    winner = case when won then me end,
    status = case when won then 'done' else 'active' end,
    updated_at = now()
    where id = m.id;
  return mv;
end $$;
