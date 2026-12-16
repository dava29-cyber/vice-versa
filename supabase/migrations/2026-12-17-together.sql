-- Together: couple achievements for shared goals, and three safehouse items they open.
-- Needs the future, decisions and memories migrations first. Safe to run more than once.
begin;

-- ── Together: couple achievements for shared goals ──────────────────────────────────────────────
-- One set for the two of you (mirrors togetherFor in src/game/achievements.ts). They open safehouse items
-- (room_catalog need 'us:<id>'). Nothing here counts money, income or disagreements, and nothing pays XP or cash.
create or replace function public.crew_achievement_reached(c uuid, achievement text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return case achievement
    when 'dream' then (select count(*) from future_goals where crew_id = c and done_at is not null) >= 1
    when 'agreed' then (select count(*) from decisions where crew_id = c and decided_at is not null) >= 3
    when 'scrapbook' then (select count(*) from memories where crew_id = c) >= 10
    else false end;
end $$;
revoke execute on function public.crew_achievement_reached(uuid, text) from public, anon, authenticated;

-- The catalog gains vision_board, table_chess and album_shelf (need 'us:<id>'); every other row is unchanged.
create or replace function public.room_catalog() returns table (item_key text, slot text, price int, need text)
language sql immutable as $$
  values
    ('mattress', 'bed', 0, null::text), ('bed_queen', 'bed', 1200, null), ('bed_canopy', 'bed', 4000, 'level:5'),
    ('crate_side', 'nightstand', 120, null), ('nightstand_wood', 'nightstand', 350, null), ('nightstand_neon', 'nightstand', 900, 'level:3'),
    ('poster_movie', 'wall', 350, null), ('map_nyc', 'wall', 800, 'ach:adventure'), ('vision_board', 'wall', 1500, 'us:dream'),
    ('neon_heart', 'wall', 1800, 'ach:romance'),
    ('blinds', 'curtains', 200, null), ('curtains_velvet', 'curtains', 500, null), ('clothes_rack', 'closet', 400, null),
    ('wardrobe', 'closet', 1100, null), ('fish_bowl', 'pet', 150, null), ('cat_bed', 'pet', 1500, 'level:4'),
    ('kitchenette', 'kitchen', 0, null), ('kitchen_marble', 'kitchen', 2600, 'level:4'), ('fridge_mini', 'fridge', 0, null),
    ('fridge_retro', 'fridge', 1100, null), ('fridge_steel', 'fridge', 1800, null), ('kettle', 'coffee', 120, null),
    ('coffee_machine', 'coffee', 450, null), ('espresso_bar', 'coffee', 1300, 'level:3'), ('table_bistro', 'dining', 700, null),
    ('island_bar', 'dining', 2800, 'level:6'), ('herb_pots', 'greenery', 120, null), ('tree_fig', 'greenery', 900, null),
    ('neon_open', 'neon', 450, null), ('neon_vv', 'neon', 1200, 'ach:ten'), ('aquarium', 'aquarium', 2200, 'savings:10000'),
    ('tv_box', 'tv', 0, null), ('tv_crt', 'tv', 500, null), ('tv_big', 'tv', 3500, 'ach:heist'),
    ('couch_thrift', 'sofa', 600, null), ('sofa_velvet', 'sofa', 2500, 'ach:romance'), ('sofa_corner', 'sofa', 3800, 'level:7'),
    ('rug_neon', 'rug', 400, null), ('rug_persian', 'rug', 1500, 'ach:date'), ('table_crate', 'table', 150, null),
    ('table_glass', 'table', 650, null), ('table_chess', 'table', 800, 'us:agreed'), ('bulb', 'light', 0, null), ('lamp_lava', 'light', 300, null),
    ('lamp_arc', 'light', 900, null), ('plant_cactus', 'plant', 150, null), ('plant_monstera', 'plant', 250, null),
    ('plant_palm', 'plant', 650, 'level:3'), ('bookshelf', 'shelf', 700, null), ('shelf_vinyl', 'shelf', 1300, 'level:5'),
    ('album_shelf', 'shelf', 1100, 'us:scrapbook'),
    ('ping_pong', 'games', 1800, null), ('pool_table', 'games', 4500, 'level:6'), ('pinball', 'arcade', 3500, 'level:7'),
    ('arcade', 'arcade', 5000, 'level:10'), ('record_player', 'music', 900, 'ach:streak3'), ('jukebox', 'music', 3000, 'level:8'),
    ('bar_cart', 'bar', 800, null), ('home_bar', 'bar', 2400, 'level:5'), ('piggy', 'safe', 200, 'savings:5000'),
    ('safe_gold', 'safe', 1000, 'savings:25000')
$$;

-- 'us:<id>' needs are open once the couple has that achievement.
create or replace function public.room_item_open(c uuid, need text, tz text default 'America/New_York') returns boolean
language plpgsql stable security definer set search_path = public as $$
declare kind text := split_part(coalesce(need, ''), ':', 1); arg text := split_part(coalesce(need, ''), ':', 2);
begin
  if need is null then return true; end if;
  if kind = 'level' then
    return exists (select 1 from profiles p where p.crew_id = c and (public.player_progress(p.id, tz)->>'level')::int >= arg::int);
  elsif kind = 'ach' then
    return exists (select 1 from profiles p where p.crew_id = c and public.achievement_reached(p.id, arg, tz));
  elsif kind = 'savings' then
    return public.crew_savings_total(c) >= arg::numeric;
  elsif kind = 'us' then
    return public.crew_achievement_reached(c, arg);
  end if;
  return false;
end $$;
revoke execute on function public.room_item_open(uuid, text, text) from public, anon, authenticated;

commit;
