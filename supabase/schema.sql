-- Leon fitness — database schema.
-- Run this in Supabase: Dashboard → SQL Editor → New query → paste all of this
-- → Run. Safe to re-run, and re-running it is the intended way to apply a
-- change: paste the WHOLE file rather than hand-picking the new lines.
--
-- Every statement here is idempotent, which takes a bit of care:
--   * tables/indexes  → "if not exists"
--   * functions       → "or replace"
--   * triggers        → "drop ... if exists" first
--   * POLICIES        → "drop policy if exists" first. Postgres has no
--     "create policy if not exists", so without the drop, a second run dies on
--     the first policy with 42710 "policy already exists" — and because the
--     policies sit ABOVE most of the "alter table add column" lines, everything
--     below them silently never runs. That's not hypothetical: it's how
--     sessions.duration_ms went missing from production for weeks while the
--     app dutifully kept sending it (found 2026-08-03).

-- ---------------------------------------------------------------------------
-- 1) PROFILES — one row per user: bodyweight, sex, unit, and data-sharing consent.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  sex text check (sex in ('male', 'female')),
  bodyweight numeric,
  -- Height is stored in the user's `unit` system (cm when kg, inches when lbs),
  -- same as bodyweight.
  height numeric,
  birth_year int,
  unit text not null default 'kg',
  -- Training profile — feeds the (future) workout generator and prefills the
  -- calculators. All optional; the app validates the values on save too.
  goal text check (goal in ('lose_fat', 'gain_muscle', 'recomp', 'maintain')),
  experience_level text check (experience_level in ('beginner', 'intermediate', 'advanced')),
  -- RETIRED 2026-07-17: no longer collected or read (experience_level already
  -- states its year range, and the real schedule is observable from logged
  -- sessions). Kept, not dropped, so existing rows aren't destroyed — dropping a
  -- column is irreversible and buys nothing here.
  training_months int,
  days_per_week int,
  session_minutes int,
  equipment text check (equipment in ('gym', 'home', 'dumbbells', 'bodyweight')),
  -- Muscles to bring up (up to 3, engine muscle names): the split generator's
  -- focus, so every new split starts from it. Validated by the app
  -- (profileFields.js cleanFocus); unknown names are ignored on read.
  focus_muscles text[],
  -- Calculator inputs, kept here so they're entered once instead of on every
  -- tool (profilePrefill.js hands them out). Wrist and ankle are stored in the
  -- `unit` system like height; body fat is a whole percent. Training start is a
  -- year so "years trained" keeps counting by itself, the way birth_year does.
  body_fat numeric,
  wrist numeric,
  ankle numeric,
  daily_steps int,
  diet text check (diet in ('omnivore', 'vegan')),
  training_start_year int,
  -- Which dashboard cards show and in what order: { order: [ids], hidden: [ids] }
  -- (lib/dashboardLayout.js). Unknown ids are dropped on read.
  dashboard_layout jsonb,
  -- The order of the Tools page: { order: [ids] } (lib/toolsLayout.js).
  tools_layout jsonb,
  -- The weekly cardio goals: { goals: [...] } (lib/cardioGoal.js). The first
  -- version kept a single { by, value }.
  cardio_goal jsonb,
  -- Choices made on cards, so they follow you between devices:
  -- { key: { v: value, t: when } }, the newest wins (lib/choices.js).
  view_choices jsonb,
  -- The Photos card (section 2l): [{ path, x, y, zoom, shown }], in order.
  -- x/y/zoom are the crop; the files themselves are never cropped. `shown` marks
  -- the one the card is on, so every device opens on it.
  dashboard_photos jsonb,
  -- The site theme from Profile → Appearance (an id from lib/theme.js THEMES),
  -- so it follows you between devices. Unknown ids are ignored on read.
  theme text,
  share_data boolean not null default false,
  -- Set by the coach in the dashboard to mark who's a client.
  coaching_status text not null default 'none' check (coaching_status in ('none', 'lead', 'client')),
  -- A coach: has a client list (/coach) and can invite clients. Only the owner
  -- can switch it, on /coach/coaches (section 2o), or the SQL editor.
  is_coach boolean not null default false,
  -- The one account that runs the app: gives and takes away coach access and
  -- sees every coach's linked clients (section 2o). Only ever set by hand in the
  -- SQL editor.
  is_owner boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- If the profiles table already exists from an earlier run, add the columns:
alter table public.profiles add column if not exists coaching_status text not null default 'none';
alter table public.profiles add column if not exists height numeric;
alter table public.profiles add column if not exists birth_year int;
alter table public.profiles add column if not exists goal text;
alter table public.profiles add column if not exists experience_level text;
alter table public.profiles add column if not exists training_months int;
alter table public.profiles add column if not exists days_per_week int;
alter table public.profiles add column if not exists session_minutes int;
alter table public.profiles add column if not exists equipment text;
alter table public.profiles add column if not exists focus_muscles text[];
alter table public.profiles add column if not exists body_fat numeric;
alter table public.profiles add column if not exists wrist numeric;
alter table public.profiles add column if not exists ankle numeric;
alter table public.profiles add column if not exists daily_steps int;
alter table public.profiles add column if not exists diet text;
alter table public.profiles add column if not exists training_start_year int;
alter table public.profiles add column if not exists dashboard_layout jsonb;
alter table public.profiles add column if not exists tools_layout jsonb;
-- The weekly cardio goal (added 2026-12-23).
alter table public.profiles add column if not exists cardio_goal jsonb;
-- The dashboard's Photos card (added 2026-12-23).
alter table public.profiles add column if not exists dashboard_photos jsonb;
-- Choices made on cards: ranges, sorts, tracked lifts (added 2026-12-24).
alter table public.profiles add column if not exists view_choices jsonb;
-- Starred exercises, by id (added 2026-12-22).
alter table public.profiles add column if not exists favorite_exercises text[];
alter table public.profiles add column if not exists theme text;
alter table public.profiles add column if not exists is_coach boolean not null default false;
-- The owner (added 2026-12-31). To choose the account, in the SQL editor:
--   update public.profiles set is_owner = true, is_coach = true
--   where id = (select id from auth.users where email = '...');
alter table public.profiles add column if not exists is_owner boolean not null default false;
create unique index if not exists profiles_one_owner on public.profiles (is_owner) where is_owner;

-- True for the owner's own requests. Security definer so policies on profiles
-- can ask it.
create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_owner);
$$;

alter table public.profiles enable row level security;

drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
  on public.profiles for select using (auth.uid() = id);
drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update using (auth.uid() = id);

-- Auto-create a profile row when someone signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- The "update their own profile" policy above covers every column, so without
-- this anyone could make themselves a coach or the owner. From the app (a
-- signed-in user, auth.uid() set) is_owner and coaching_status never change, and
-- is_coach only when the owner changes someone else's (owner_set_coach, section
-- 2o). The SQL editor and Table Editor carry no user, so they still can.
create or replace function public.protect_profile_flags()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.is_coach := false;
      new.is_owner := false;
      new.coaching_status := 'none';
    else
      if old.id = auth.uid() or not public.is_owner() then
        new.is_coach := old.is_coach;
      end if;
      new.is_owner := old.is_owner;
      new.coaching_status := old.coaching_status;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_flags on public.profiles;
create trigger protect_profile_flags
  before insert or update on public.profiles
  for each row execute function public.protect_profile_flags();

-- NICKNAMES (added 2026-12-24) — display_name is what friends, the community and
-- the coach see, so the app's rules for it (src/lib/nickname.js) are kept here
-- too: a request that skips the app can't get round them. Change a rule or a
-- list in BOTH; scripts/test-limits-sql.mjs compares them.
-- Says what's wrong with a name, or null when it's fine.
create or replace function public.nickname_problem(p_name text, p_coach boolean default false)
returns text language plpgsql immutable set search_path = public as $$
declare
  plain text;
  solid text;
  collapsed text;
  shape text;
begin
  if char_length(p_name) < 2 then return 'short'; end if;
  if char_length(p_name) > 20 then return 'long'; end if;
  -- Symbols, and characters that can't be seen or turn the text around.
  if p_name ~ '[\u0001-\u001f!-&(-,/:-@\[-\^`{-\u00a0\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2000-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff\U0001F300-\U0001FAFF\U000E0000-\U000E0FFF]' then
    return 'characters';
  end if;
  -- Accents off, lookalike letters from other alphabets to ours, then the usual
  -- number-for-letter swaps.
  plain := regexp_replace(normalize(p_name, NFKD), '[\u0300-\u036f]', '', 'g');
  plain := lower(translate(plain, 'АЕОРСУХІЈЅԀӀΟΑΕΙаеорсухіјѕԁɡӏοαει', 'aeopcyxijsdloaeiaeopcyxijsdgloaei'));
  plain := translate(plain, '013456789@$!+€£', 'oieasgtbgasitel');
  solid := regexp_replace(plain, '[^a-z]', '', 'g');
  collapsed := regexp_replace(solid, '(.)\1+', '\1', 'g');
  if exists (
    select 1 from unnest(array[
      'fuck', 'shit', 'bitch', 'whore', 'slut', 'bastard', 'asshole', 'dickhead',
      'motherfuck', 'bullshit', 'dumbass', 'jackass', 'nigger', 'nigga',
      'faggot', 'wetback', 'beaner', 'tranny', 'blowjob', 'handjob', 'cumshot',
      'jizz', 'dildo', 'penis', 'vagina', 'pedophile', 'molest', 'hitler',
      'porn'
    ]) w where strpos(solid, w) > 0 or strpos(collapsed, w) > 0
  ) or regexp_split_to_array(plain, '[^a-z]+') && array[
      'ass', 'arse', 'anal', 'anus', 'cum', 'sex', 'tit', 'tits', 'boob',
      'boobs', 'cock', 'dick', 'prick', 'twat', 'wank', 'wanker', 'fag', 'fags',
      'coon', 'nazi', 'pedo', 'pussy', 'homo', 'hoe', 'thot', 'milf', 'cunt',
      'rape', 'raped', 'rapes', 'rapist', 'retard', 'spic', 'chink', 'kike',
      'kys'
    ] then
    return 'blocked';
  end if;
  -- Nobody passes for Leon (the owner; p_coach is for that account), doubled
  -- letters ("Leeon") or not. "Leon K" is
  -- fine. In a name with our letters in it, any other letter counts as the one
  -- it stands in for ("Leoո" with an Armenian letter).
  if not p_coach then
    shape := regexp_replace(case when p_name ~ '[A-Za-z]' then regexp_replace(plain, '[^ -~]', '?', 'g') else plain end, '[^a-z?]', '', 'g');
    if shape ~ '^(the|real|of+icial|coach(ing)?)*[li?]+[e?]+[o?]+(n+|[?])(coach(ing)?|lifts|fitnes+|of+icial)*$' then
      return 'reserved';
    end if;
  end if;
  return null;
end;
$$;

-- Only a name that CHANGES is checked, so an account whose name is from before
-- this rule can still save the rest of its profile. Names set by hand in the
-- SQL editor aren't checked.
create or replace function public.check_nickname()
returns trigger language plpgsql set search_path = public as $$
declare
  was text;
  owner boolean;
  problem text;
begin
  if auth.uid() is null then
    return new;
  end if;
  -- Read from the table, not "old": the app saves with an upsert, which comes
  -- through here as an insert first.
  select display_name, is_owner into was, owner from public.profiles where id = new.id;
  if new.display_name is not distinct from was then
    return new;
  end if;
  new.display_name := nullif(btrim(regexp_replace(new.display_name, '[\s\u00a0\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g')), '');
  if new.display_name is null then
    return new;
  end if;
  problem := public.nickname_problem(new.display_name, coalesce(owner, false));
  if problem is not null then
    raise exception 'nickname_%', problem using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists check_nickname on public.profiles;
create trigger check_nickname
  before insert or update on public.profiles
  for each row execute function public.check_nickname();

-- ---------------------------------------------------------------------------
-- 2) SESSIONS — each user's workout log. Exercises/sets stored as JSON so the
--    shape matches the app; protected so users only see their own.
-- ---------------------------------------------------------------------------
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date timestamptz not null,
  name text,
  unit text not null default 'kg',
  exercises jsonb not null default '[]'::jsonb,
  -- How long the session took, in milliseconds (nullable; older rows and
  -- sessions where it couldn't be measured are null). Powers the dashboard's
  -- training-time stats.
  duration_ms bigint,
  -- When training actually ran, from the first logged set to the last. Unlike
  -- `date` above (which is noon-pinned so day bucketing can't drift across
  -- timezones) these carry a real time of day, and are editable by the user.
  -- Nullable: older rows, and sessions whose window wasn't plausible.
  started_at timestamptz,
  ended_at timestamptz,
  -- Warm-up and cool-down, in milliseconds. Part of duration_ms, not on top.
  warmup_ms bigint,
  cooldown_ms bigint,
  created_at timestamptz not null default now()
);

-- If the sessions table already exists from an earlier run, add the columns:
alter table public.sessions add column if not exists duration_ms bigint;
alter table public.sessions add column if not exists started_at timestamptz;
alter table public.sessions add column if not exists ended_at timestamptz;
alter table public.sessions add column if not exists warmup_ms bigint;
alter table public.sessions add column if not exists cooldown_ms bigint;
-- When the row last changed, stamped by the database (the trigger below), never
-- by the app. Lets the app download only the sessions changed since its last
-- visit instead of the whole history (lib/workoutRemote.js fetchRemoteHistory).
-- Existing rows get the time this line first runs, which is all that needs.
alter table public.sessions add column if not exists updated_at timestamptz not null default now();

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists sessions_touch_updated_at on public.sessions;
create trigger sessions_touch_updated_at
  before update on public.sessions
  for each row execute function public.touch_updated_at();

create index if not exists sessions_user_updated_idx on public.sessions (user_id, updated_at);

alter table public.sessions enable row level security;

drop policy if exists "Users can view their own sessions" on public.sessions;
create policy "Users can view their own sessions"
  on public.sessions for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own sessions" on public.sessions;
create policy "Users can insert their own sessions"
  on public.sessions for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own sessions" on public.sessions;
create policy "Users can update their own sessions"
  on public.sessions for update using (auth.uid() = user_id);
drop policy if exists "Users can delete their own sessions" on public.sessions;
create policy "Users can delete their own sessions"
  on public.sessions for delete using (auth.uid() = user_id);

create index if not exists sessions_user_date_idx on public.sessions (user_id, date desc);

-- ---------------------------------------------------------------------------
-- 2b) BODYWEIGHT_LOG — each user's bodyweight over time (one row per weigh-in).
--     Separate from profiles.bodyweight (the single "current" value); this is
--     the time series behind the dashboard's bodyweight chart.
-- ---------------------------------------------------------------------------
create table if not exists public.bodyweight_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date timestamptz not null,
  weight numeric not null,
  unit text not null default 'kg',
  created_at timestamptz not null default now()
);

alter table public.bodyweight_log enable row level security;

drop policy if exists "Users can view their own bodyweight" on public.bodyweight_log;
create policy "Users can view their own bodyweight"
  on public.bodyweight_log for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own bodyweight" on public.bodyweight_log;
create policy "Users can insert their own bodyweight"
  on public.bodyweight_log for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own bodyweight" on public.bodyweight_log;
create policy "Users can update their own bodyweight"
  on public.bodyweight_log for update using (auth.uid() = user_id);
drop policy if exists "Users can delete their own bodyweight" on public.bodyweight_log;
create policy "Users can delete their own bodyweight"
  on public.bodyweight_log for delete using (auth.uid() = user_id);

create index if not exists bodyweight_user_date_idx on public.bodyweight_log (user_id, date desc);

-- ---------------------------------------------------------------------------
-- 2c) PROGRAMS — each user's active training program (the rotating routine).
--     One row per user; the whole program (days, planned exercises, pointer)
--     is a single JSON blob so the shape matches the app. Upsert by user_id.
-- ---------------------------------------------------------------------------
create table if not exists public.programs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.programs enable row level security;

drop policy if exists "Users can view their own program" on public.programs;
create policy "Users can view their own program"
  on public.programs for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own program" on public.programs;
create policy "Users can insert their own program"
  on public.programs for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own program" on public.programs;
create policy "Users can update their own program"
  on public.programs for update using (auth.uid() = user_id);
drop policy if exists "Users can delete their own program" on public.programs;
create policy "Users can delete their own program"
  on public.programs for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 2d) BLOCKS — each user's specialization blocks (muscle-group focus phases).
--     One row per user; the whole list is a single JSON array. Upsert by user_id.
-- ---------------------------------------------------------------------------
create table if not exists public.blocks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.blocks enable row level security;

drop policy if exists "Users can view their own blocks" on public.blocks;
create policy "Users can view their own blocks"
  on public.blocks for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own blocks" on public.blocks;
create policy "Users can insert their own blocks"
  on public.blocks for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own blocks" on public.blocks;
create policy "Users can update their own blocks"
  on public.blocks for update using (auth.uid() = user_id);
drop policy if exists "Users can delete their own blocks" on public.blocks;
create policy "Users can delete their own blocks"
  on public.blocks for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 2e) DAY_ANNOTATIONS — non-workout day markers: sick, injured, traveling,
--     resting, or another reason, each with an optional note. Independent of
--     sessions — a day can have both a logged workout and an annotation (you
--     trained through it). One row per annotated day.
-- ---------------------------------------------------------------------------
create table if not exists public.day_annotations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date timestamptz not null,
  reason text not null,
  note text,
  created_at timestamptz not null default now()
);

alter table public.day_annotations enable row level security;

drop policy if exists "Users can view their own day annotations" on public.day_annotations;
create policy "Users can view their own day annotations"
  on public.day_annotations for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own day annotations" on public.day_annotations;
create policy "Users can insert their own day annotations"
  on public.day_annotations for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own day annotations" on public.day_annotations;
create policy "Users can update their own day annotations"
  on public.day_annotations for update using (auth.uid() = user_id);
drop policy if exists "Users can delete their own day annotations" on public.day_annotations;
create policy "Users can delete their own day annotations"
  on public.day_annotations for delete using (auth.uid() = user_id);

create index if not exists day_annotations_user_date_idx on public.day_annotations (user_id, date desc);

-- ---------------------------------------------------------------------------
-- 2f) INJURIES — a hurt body part tracked over its whole life, not a day.
--     An injury opens, gets better or worse across weeks, changes what the app
--     recommends the whole time, and then resolves. Deliberately NOT a run of
--     day_annotations rows: marking a day 'injury' SPENDS that day's split slot
--     (see SLOT_CONSUMING_REASONS in src/lib/program.js), so a three-week injury
--     stored that way would silently burn twenty-one slots. A day annotation may
--     point at an injury via day_annotations.injury_id (added below); that link
--     is the only thing joining the two.
--
--     `kind` is 'joint' (area is an id from JOINT_AREAS in src/lib/injuryConfig.js)
--     or 'muscle' (area is an engine muscle name). `status` is active | managing
--     | resolved.
--
--     checkins  — [{ id, date, pain 0-10, note }], the pain trend
--     rehab     — [{ id, date, kind, note }], what you DID about it. Separate
--                 from checkins because one is an observation and the other an
--                 action; together they answer "is it healing" and "am I doing
--                 anything about it", which are different questions.
--     verdicts  — { exerciseId: 'hurts' | 'ok' }, the user overriding our guess
--                 about which movements aggravate it
--     All three are jsonb rather than tables of their own: small, never queried
--     apart from their injury, and atomic to save alongside a status change.
-- ---------------------------------------------------------------------------
create table if not exists public.injuries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  area text not null,
  side text,
  label text,
  status text not null default 'active',
  started_at timestamptz not null,
  resolved_at timestamptz,
  note text,
  checkins jsonb not null default '[]'::jsonb,
  rehab jsonb not null default '[]'::jsonb,
  verdicts jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- `rehab` shipped after the table did, so the create above is skipped on any
-- database that already has it — this is the line that actually adds the column
-- for existing installs. The client retries the save without it when it's
-- missing (missingRehabColumn in src/lib/workoutRemote.js).
alter table public.injuries add column if not exists rehab jsonb not null default '[]'::jsonb;

alter table public.injuries enable row level security;

drop policy if exists "Users can view their own injuries" on public.injuries;
create policy "Users can view their own injuries"
  on public.injuries for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own injuries" on public.injuries;
create policy "Users can insert their own injuries"
  on public.injuries for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own injuries" on public.injuries;
create policy "Users can update their own injuries"
  on public.injuries for update using (auth.uid() = user_id);
drop policy if exists "Users can delete their own injuries" on public.injuries;
create policy "Users can delete their own injuries"
  on public.injuries for delete using (auth.uid() = user_id);

create index if not exists injuries_user_started_idx on public.injuries (user_id, started_at desc);

-- The optional link from "I couldn't train on the 14th" to the injury that
-- explains it. Added after day_annotations shipped, so it's an ALTER rather than
-- a column in the create above — and the client retries without it when the
-- column is missing (missingInjuryIdColumn in src/lib/workoutRemote.js), so an
-- un-migrated database loses the link and nothing else.
alter table public.day_annotations
  add column if not exists injury_id uuid references public.injuries(id) on delete set null;

-- ---------------------------------------------------------------------------
-- 2g) EXERCISE_NOTES — each user's per-movement notes (form cues, machine
--     settings), keyed by exercise id/name. One row per user; the whole map is
--     a single JSON object, same pattern as PROGRAMS/BLOCKS. Upsert by user_id.
-- ---------------------------------------------------------------------------
create table if not exists public.exercise_notes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.exercise_notes enable row level security;

drop policy if exists "Users can view their own exercise notes" on public.exercise_notes;
create policy "Users can view their own exercise notes"
  on public.exercise_notes for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own exercise notes" on public.exercise_notes;
create policy "Users can insert their own exercise notes"
  on public.exercise_notes for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own exercise notes" on public.exercise_notes;
create policy "Users can update their own exercise notes"
  on public.exercise_notes for update using (auth.uid() = user_id);
drop policy if exists "Users can delete their own exercise notes" on public.exercise_notes;
create policy "Users can delete their own exercise notes"
  on public.exercise_notes for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 2h) CLIENTS — the coach's client list: each client's name, profile, notes and
--     the programs written for them. One row per coach; the whole list is a
--     single JSON array, same pattern as PROGRAMS/EXERCISE_NOTES. Only ever
--     read and written by the account that owns it.
-- ---------------------------------------------------------------------------
create table if not exists public.clients (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.clients enable row level security;

drop policy if exists "Users can view their own clients" on public.clients;
create policy "Users can view their own clients"
  on public.clients for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own clients" on public.clients;
create policy "Users can insert their own clients"
  on public.clients for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own clients" on public.clients;
create policy "Users can update their own clients"
  on public.clients for update using (auth.uid() = user_id);
drop policy if exists "Users can delete their own clients" on public.clients;
create policy "Users can delete their own clients"
  on public.clients for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 2i) COACHING — a client card (2h) linked to the client's real account.
--
--     The coach makes an invite for one card; the client opens the link,
--     signs in and accepts. While that link is ACTIVE the coach can read the
--     client's log, weight, injuries, day markers, program and profile — never
--     write to them — and the client can end it any time. Every coach-read
--     policy goes through is_coach_of(), so ending the link cuts access on the
--     very next request.
--
--     coach_links is written only through the functions below (no insert /
--     update policies), so a status or client_id can't be forged from the app.
--     card_id is the id of the card inside the coach's clients.data array.
-- ---------------------------------------------------------------------------
create table if not exists public.coach_links (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid references auth.users(id) on delete cascade,
  card_id text not null,
  code text not null unique,
  status text not null default 'pending' check (status in ('pending', 'active', 'ended')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  ended_at timestamptz
);

-- One coach at a time per client.
create unique index if not exists coach_links_one_active_per_client
  on public.coach_links (client_id) where status = 'active';
create index if not exists coach_links_coach_idx on public.coach_links (coach_id, status);

alter table public.coach_links enable row level security;

drop policy if exists "Coach and client can view their links" on public.coach_links;
create policy "Coach and client can view their links"
  on public.coach_links for select using (auth.uid() = coach_id or auth.uid() = client_id);

-- True while the signed-in user is the ACTIVE coach of `target`. Security
-- definer so the policies that call it don't run coach_links' own RLS.
create or replace function public.is_coach_of(target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.coach_links
    where coach_id = auth.uid() and client_id = target and status = 'active'
  );
$$;

-- What a coach is called where their clients see them. Internal: the functions
-- that hand it out decide who may ask.
create or replace function public.coach_name(p_coach uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select coalesce(nullif(btrim(display_name), ''), case when is_owner then 'Leon' end)
      from public.profiles where id = p_coach),
    'Your coach');
$$;
revoke execute on function public.coach_name(uuid) from public, anon, authenticated;

-- Whether a coach is the owner. If not, the owner sees their clients too, and
-- the invite says so. Internal, like the one above.
create or replace function public.coach_is_owner(p_coach uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = p_coach and is_owner);
$$;
revoke execute on function public.coach_is_owner(uuid) from public, anon, authenticated;

-- The name the client goes by, saved when they accept — the coach can't read
-- an email, and a card made from the join link needs something to be called.
alter table public.coach_links add column if not exists client_name text;

-- Who ended the link. A client the coach removed can't come back through the
-- permanent join link, only through a new personal invite. Null on links that
-- ended before 2026-12-25: nobody knows, so those people can still use it.
alter table public.coach_links add column if not exists ended_by uuid references auth.users(id) on delete set null;

-- True when the last thing that happened between the two is the coach ending it.
-- Internal.
create or replace function public.removed_by_coach(p_coach uuid, p_client uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select status = 'ended' and ended_by = coach_id from public.coach_links
    where coach_id = p_coach and client_id = p_client
    order by status = 'active' desc, ended_at desc nulls last limit 1
  ), false);
$$;
revoke execute on function public.removed_by_coach(uuid, uuid) from public, anon, authenticated;

-- COACH_JOIN_CODES — the coach's one permanent link (/join/<code>), for anyone.
-- Whoever accepts it gets a brand-new card in the coach's list, already
-- linked. Resetting replaces the code, so a link that got around stops
-- working. Read by the coach only; written only through the functions below.
create table if not exists public.coach_join_codes (
  coach_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);

alter table public.coach_join_codes enable row level security;

drop policy if exists "Coach can view their join code" on public.coach_join_codes;
create policy "Coach can view their join code"
  on public.coach_join_codes for select using (auth.uid() = coach_id);

-- The coach's join code, made on first ask. `p_reset` swaps in a new one.
create or replace function public.coach_join_code(p_reset boolean default false)
returns text language plpgsql security definer set search_path = public as $$
declare
  c text;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and is_coach) then
    raise exception 'Only the coach can invite' using errcode = '42501';
  end if;
  if not p_reset then
    select code into c from public.coach_join_codes where coach_id = auth.uid();
    if found then
      return c;
    end if;
  end if;
  insert into public.coach_join_codes (coach_id, code)
    values (auth.uid(), replace(gen_random_uuid()::text, '-', ''))
    on conflict (coach_id) do update set code = excluded.code, created_at = now()
    returning code into c;
  return c;
end;
$$;

-- A fresh invite for one card. Only the coach account (profiles.is_coach,
-- which the app can't set — see protect_profile_flags). A new invite replaces
-- the card's open one; a card that's already linked can't get another.
create or replace function public.create_coach_invite(p_card_id text)
returns public.coach_links language plpgsql security definer set search_path = public as $$
declare
  l public.coach_links;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and is_coach) then
    raise exception 'Only the coach can invite' using errcode = '42501';
  end if;
  if p_card_id is null or char_length(p_card_id) = 0 or char_length(p_card_id) > 100 then
    raise exception 'Bad card id' using errcode = '22023';
  end if;
  if exists (select 1 from public.coach_links where coach_id = auth.uid() and card_id = p_card_id and status = 'active') then
    raise exception 'Already linked' using errcode = '23505';
  end if;
  update public.coach_links set status = 'ended', ended_at = now()
    where coach_id = auth.uid() and card_id = p_card_id and status = 'pending';
  -- gen_random_uuid() is 122 random bits: unguessable, and built in.
  insert into public.coach_links (coach_id, card_id, code)
    values (auth.uid(), p_card_id, replace(gen_random_uuid()::text, '-', ''))
    returning * into l;
  return l;
end;
$$;

-- What the invite page shows before anyone accepts: whose invite it is and
-- whether it still works. Callable signed out, so the page can say who's
-- asking before the sign-in prompt. Says nothing about any client.
create or replace function public.invite_info(p_code text)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  l public.coach_links;
  j public.coach_join_codes;
begin
  -- The coach's permanent join link: open, except to someone the coach removed.
  select * into j from public.coach_join_codes where code = p_code;
  if found then
    return json_build_object(
      'state', case when exists (
        select 1 from public.coach_links
        where coach_id = j.coach_id and client_id = auth.uid() and status = 'active'
      ) then 'linked' when public.removed_by_coach(j.coach_id, auth.uid()) then 'removed' else 'open' end,
      'coach_name', public.coach_name(j.coach_id),
      'by_owner', public.coach_is_owner(j.coach_id),
      'is_self', auth.uid() is not null and j.coach_id = auth.uid()
    );
  end if;
  select * into l from public.coach_links where code = p_code;
  if not found then
    return json_build_object('state', 'invalid');
  end if;
  return json_build_object(
    'state', case when l.status <> 'pending' then 'used' when l.expires_at < now() then 'expired' else 'open' end,
    'coach_name', public.coach_name(l.coach_id),
    'by_owner', public.coach_is_owner(l.coach_id),
    'is_self', auth.uid() is not null and l.coach_id = auth.uid()
  );
end;
$$;

-- The client says yes. Ends any coach they already had (one at a time).
create or replace function public.accept_coach_invite(p_code text)
returns public.coach_links language plpgsql security definer set search_path = public as $$
declare
  l public.coach_links;
  j public.coach_join_codes;
  me text;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  -- What the coach will call this client: their nickname, else the part of
  -- their email before the @.
  select coalesce(nullif(p.display_name, ''), split_part(u.email, '@', 1)) into me
    from auth.users u left join public.profiles p on p.id = u.id
    where u.id = auth.uid();

  -- The coach's permanent join link: a new card, linked straight away.
  select * into j from public.coach_join_codes where code = p_code;
  if found then
    if j.coach_id = auth.uid() then
      raise exception 'That is your own invite' using errcode = '22023';
    end if;
    -- Already this coach's client: nothing to do.
    select * into l from public.coach_links
      where coach_id = j.coach_id and client_id = auth.uid() and status = 'active';
    if found then
      return l;
    end if;
    if public.removed_by_coach(j.coach_id, auth.uid()) then
      raise exception 'Invite not valid' using errcode = 'P0002';
    end if;
    update public.coach_links set status = 'ended', ended_at = now(), ended_by = auth.uid()
      where client_id = auth.uid() and status = 'active';
    insert into public.coach_links (coach_id, client_id, card_id, code, status, accepted_at, expires_at, client_name)
      values (j.coach_id, auth.uid(), 'join-' || replace(gen_random_uuid()::text, '-', ''),
              replace(gen_random_uuid()::text, '-', ''), 'active', now(), now(), me)
      returning * into l;
    return l;
  end if;

  select * into l from public.coach_links where code = p_code for update;
  if not found or l.status <> 'pending' or l.expires_at < now() then
    raise exception 'Invite not valid' using errcode = 'P0002';
  end if;
  if l.coach_id = auth.uid() then
    raise exception 'That is your own invite' using errcode = '22023';
  end if;
  update public.coach_links set status = 'ended', ended_at = now(), ended_by = auth.uid()
    where client_id = auth.uid() and status = 'active';
  update public.coach_links set client_id = auth.uid(), status = 'active', accepted_at = now(), client_name = me
    where id = l.id
    returning * into l;
  return l;
end;
$$;

-- Either side ends a link (or the coach withdraws an open invite).
create or replace function public.end_coach_link(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.coach_links set status = 'ended', ended_at = now(), ended_by = auth.uid()
    where id = p_id and status in ('pending', 'active')
      and (coach_id = auth.uid() or client_id = auth.uid());
$$;

-- The client's side: who coaches me, and since when. The coach's name lives
-- in their profile, which the client can't read directly.
create or replace function public.my_coach()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'link_id', l.id,
    'coach_id', l.coach_id,
    'coach_name', public.coach_name(l.coach_id),
    'by_owner', public.coach_is_owner(l.coach_id),
    'since', l.accepted_at
  )
  from public.coach_links l
  where l.client_id = auth.uid() and l.status = 'active'
  limit 1;
$$;

-- The coach READS a linked client's data. These sit beside each table's
-- "view their own" policy (policies OR together); there are no coach write
-- policies on any of them.
drop policy if exists "Coach can view a linked client's profile" on public.profiles;
create policy "Coach can view a linked client's profile"
  on public.profiles for select using (public.is_coach_of(id));
drop policy if exists "Coach can view a linked client's sessions" on public.sessions;
create policy "Coach can view a linked client's sessions"
  on public.sessions for select using (public.is_coach_of(user_id));
drop policy if exists "Coach can view a linked client's bodyweight" on public.bodyweight_log;
create policy "Coach can view a linked client's bodyweight"
  on public.bodyweight_log for select using (public.is_coach_of(user_id));
drop policy if exists "Coach can view a linked client's program" on public.programs;
create policy "Coach can view a linked client's program"
  on public.programs for select using (public.is_coach_of(user_id));
drop policy if exists "Coach can view a linked client's injuries" on public.injuries;
create policy "Coach can view a linked client's injuries"
  on public.injuries for select using (public.is_coach_of(user_id));
drop policy if exists "Coach can view a linked client's day annotations" on public.day_annotations;
create policy "Coach can view a linked client's day annotations"
  on public.day_annotations for select using (public.is_coach_of(user_id));

-- COACH_PROGRAMS — a split the coach sends to a linked client. The client's
-- app copies it into their own programs (2c), locked, and picks up every later
-- edit; `id` is the program's id on both sides. The client only sees rows from
-- their CURRENT coach, so ending the link unlocks their copy.
create table if not exists public.coach_programs (
  id text primary key,
  coach_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  make_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create index if not exists coach_programs_client_idx on public.coach_programs (client_id);

alter table public.coach_programs enable row level security;

drop policy if exists "Coach and client can view sent programs" on public.coach_programs;
create policy "Coach and client can view sent programs"
  on public.coach_programs for select using (
    auth.uid() = coach_id
    or (auth.uid() = client_id and exists (
      select 1 from public.coach_links l
      where l.client_id = auth.uid() and l.coach_id = coach_programs.coach_id and l.status = 'active'
    ))
  );
drop policy if exists "Coach can send programs" on public.coach_programs;
create policy "Coach can send programs"
  on public.coach_programs for insert with check (auth.uid() = coach_id and public.is_coach_of(client_id));
drop policy if exists "Coach can update sent programs" on public.coach_programs;
create policy "Coach can update sent programs"
  on public.coach_programs for update using (auth.uid() = coach_id)
  with check (auth.uid() = coach_id and public.is_coach_of(client_id));
drop policy if exists "Coach can stop sending programs" on public.coach_programs;
create policy "Coach can stop sending programs"
  on public.coach_programs for delete using (auth.uid() = coach_id);

-- COACH_NOTES — what the coach says to a client: a comment on a session
-- (target_id = session id), a reply to a check-in (target_id = check-in id),
-- or a general note. The client marks them read through the function below.
create table if not exists public.coach_notes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'general' check (kind in ('session', 'checkin', 'general')),
  target_id text,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists coach_notes_client_idx on public.coach_notes (client_id, created_at desc);

alter table public.coach_notes enable row level security;

drop policy if exists "Coach and client can view notes" on public.coach_notes;
create policy "Coach and client can view notes"
  on public.coach_notes for select using (auth.uid() = coach_id or auth.uid() = client_id);
drop policy if exists "Coach can write notes" on public.coach_notes;
create policy "Coach can write notes"
  on public.coach_notes for insert
  with check (auth.uid() = coach_id and public.is_coach_of(client_id) and read_at is null);
drop policy if exists "Coach can delete notes" on public.coach_notes;
create policy "Coach can delete notes"
  on public.coach_notes for delete using (auth.uid() = coach_id);

create or replace function public.mark_coach_notes_read(p_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update public.coach_notes set read_at = now()
    where client_id = auth.uid() and id = any(p_ids) and read_at is null;
$$;

-- COACH_TARGETS — the numbers the coach sets for a client: goal weight,
-- calories, protein, carbs, fat ({ goalWeight, unit, calories, protein,
-- carbs, fat }). One row per client.
create table if not exists public.coach_targets (
  client_id uuid primary key references auth.users(id) on delete cascade,
  coach_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.coach_targets enable row level security;

drop policy if exists "Coach and client can view targets" on public.coach_targets;
create policy "Coach and client can view targets"
  on public.coach_targets for select using (auth.uid() = client_id or public.is_coach_of(client_id));
drop policy if exists "Coach can set targets" on public.coach_targets;
create policy "Coach can set targets"
  on public.coach_targets for insert with check (auth.uid() = coach_id and public.is_coach_of(client_id));
drop policy if exists "Coach can change targets" on public.coach_targets;
create policy "Coach can change targets"
  on public.coach_targets for update using (public.is_coach_of(client_id))
  with check (auth.uid() = coach_id and public.is_coach_of(client_id));

-- CHECKINS — the client's weekly check-in: 1-5 scores and a note
-- ({ sleep, energy, stress, training, hunger, diet, note }). One per week,
-- keyed by the week's Monday. The client's own; the coach reads while linked.
create table if not exists public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week_start)
);

alter table public.checkins enable row level security;

drop policy if exists "Client and coach can view check-ins" on public.checkins;
create policy "Client and coach can view check-ins"
  on public.checkins for select using (auth.uid() = user_id or public.is_coach_of(user_id));
drop policy if exists "Users can insert their own check-ins" on public.checkins;
create policy "Users can insert their own check-ins"
  on public.checkins for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own check-ins" on public.checkins;
create policy "Users can update their own check-ins"
  on public.checkins for update using (auth.uid() = user_id);
drop policy if exists "Users can delete their own check-ins" on public.checkins;
create policy "Users can delete their own check-ins"
  on public.checkins for delete using (auth.uid() = user_id);

-- WEEKLY_LOG — food and body fat, once a week (added 2026-10-06): the week's
-- average calories and protein a day, and body fat when they measured it.
-- Everyone's, coached or not; a coached client fills it in with the check-in
-- (same Monday key). The coach reads while linked. Weigh-ins stay daily in
-- bodyweight_log.
create table if not exists public.weekly_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  calories int check (calories between 0 and 20000),
  protein int check (protein between 0 and 1000),
  body_fat numeric check (body_fat between 4 and 65),
  updated_at timestamptz not null default now(),
  unique (user_id, week_start)
);

-- Added 2026-12-22: carbs and fat eaten, grams a day like protein.
alter table public.weekly_log add column if not exists carbs int check (carbs between 0 and 2000);
alter table public.weekly_log add column if not exists fat int check (fat between 0 and 1000);

alter table public.weekly_log enable row level security;

drop policy if exists "Client and coach can view the weekly log" on public.weekly_log;
create policy "Client and coach can view the weekly log"
  on public.weekly_log for select using (auth.uid() = user_id or public.is_coach_of(user_id));
drop policy if exists "Users can insert their own weekly log" on public.weekly_log;
create policy "Users can insert their own weekly log"
  on public.weekly_log for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own weekly log" on public.weekly_log;
create policy "Users can update their own weekly log"
  on public.weekly_log for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users can delete their own weekly log" on public.weekly_log;
create policy "Users can delete their own weekly log"
  on public.weekly_log for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 2j) MESSAGES — a chat between the coach and one linked client, with photos
--     and short videos. Only the two of them, and only while their link is
--     ACTIVE: unlinking hides the whole conversation from both sides.
--     A message is text, a file in the private chat-media bucket, or both.
--     read_at is set only through mark_messages_read (no update policy).
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text check (char_length(body) <= 4000),
  media_path text,
  media_type text check (media_type in ('image', 'video')),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (body is not null or media_path is not null)
);

-- Added 2026-10-06. reply_to: the message this one answers (a deleted
-- original leaves the reply standing). card: something from the app shared
-- into the chat — an exercise, a split, a workout or a weekly check-in — as a
-- snapshot, so it reads the same later (shape in lib/chatCards.js).
alter table public.messages add column if not exists reply_to uuid references public.messages(id) on delete set null;
alter table public.messages add column if not exists card jsonb;
-- The first version's "text or a file" rule would turn a card-only message
-- away; drop it whatever Postgres named it.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.messages'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%media_path IS NOT NULL%'
      and pg_get_constraintdef(oid) not like '%card%'
  loop
    execute format('alter table public.messages drop constraint %I', c.conname);
  end loop;
end;
$$;
alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages add constraint messages_content_check
  check (body is not null or media_path is not null or card is not null);
alter table public.messages drop constraint if exists messages_card_size;
alter table public.messages add constraint messages_card_size
  check (card is null or octet_length(card::text) <= 100000);

create index if not exists messages_pair_idx on public.messages (coach_id, client_id, created_at desc);

alter table public.messages enable row level security;

-- True while the signed-in user is one of the two people in an ACTIVE link.
-- Takes text so the storage policies can pass folder names straight in.
create or replace function public.chat_member(p_coach text, p_client text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
    and auth.uid()::text in (p_coach, p_client)
    and exists (
      select 1 from public.coach_links
      where coach_id::text = p_coach and client_id::text = p_client and status = 'active'
    );
$$;

drop policy if exists "Chat members can view messages" on public.messages;
create policy "Chat members can view messages"
  on public.messages for select using (public.chat_member(coach_id::text, client_id::text));
drop policy if exists "Chat members can send messages" on public.messages;
create policy "Chat members can send messages"
  on public.messages for insert with check (
    sender_id = auth.uid() and read_at is null and public.chat_member(coach_id::text, client_id::text)
  );
drop policy if exists "Senders can delete their messages" on public.messages;
create policy "Senders can delete their messages"
  on public.messages for delete using (sender_id = auth.uid());

-- Everything the other person sent in this chat, marked read.
create or replace function public.mark_messages_read(p_coach uuid, p_client uuid)
returns void language sql security definer set search_path = public as $$
  update public.messages set read_at = now()
    where coach_id = p_coach and client_id = p_client
      and sender_id <> auth.uid() and read_at is null
      and public.chat_member(p_coach::text, p_client::text);
$$;

-- New messages arrive live (Supabase Realtime, which applies the select
-- policy above). Added only once — adding twice is an error.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;

-- REACTIONS — one emoji per person per message; picking another replaces it.
-- Same rule as the messages: only the two people in an active link.
create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

alter table public.message_reactions enable row level security;

create or replace function public.chat_message_member(p_message uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.messages m
    where m.id = p_message and public.chat_member(m.coach_id::text, m.client_id::text)
  );
$$;

drop policy if exists "Chat members can view reactions" on public.message_reactions;
create policy "Chat members can view reactions"
  on public.message_reactions for select using (public.chat_message_member(message_id));
drop policy if exists "Chat members can react" on public.message_reactions;
create policy "Chat members can react"
  on public.message_reactions for insert with check (user_id = auth.uid() and public.chat_message_member(message_id));
drop policy if exists "Chat members can change their reaction" on public.message_reactions;
create policy "Chat members can change their reaction"
  on public.message_reactions for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.chat_message_member(message_id));
drop policy if exists "Chat members can remove their reaction" on public.message_reactions;
create policy "Chat members can remove their reaction"
  on public.message_reactions for delete using (user_id = auth.uid());

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions'
  ) then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end;
$$;

-- CHAT-MEDIA — the photos and videos. Private: every file is fetched through
-- a short-lived signed link. Path: <coach_id>/<client_id>/<file>, so the
-- policies can check the link from the folder names. 50 MB a file (the free
-- plan's cap).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Chat members can view chat media" on storage.objects;
create policy "Chat members can view chat media"
  on storage.objects for select using (
    bucket_id = 'chat-media'
    and public.chat_member((storage.foldername(name))[1], (storage.foldername(name))[2])
  );
drop policy if exists "Chat members can upload chat media" on storage.objects;
create policy "Chat members can upload chat media"
  on storage.objects for insert with check (
    bucket_id = 'chat-media'
    and public.chat_member((storage.foldername(name))[1], (storage.foldername(name))[2])
  );
drop policy if exists "Uploaders can delete their chat media" on storage.objects;
create policy "Uploaders can delete their chat media"
  on storage.objects for delete using (bucket_id = 'chat-media' and owner_id = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- 2k) COMMUNITY — a feed the coach's clients share with each other: a caption,
--     something from the app (a workout, a split or an exercise — shape in
--     lib/chatCards.js; check-ins stay between client and coach), or both.
--     Emoji reactions and comments under each post.
--     One community per coach: the coach and every client with an ACTIVE link.
--     Someone who leaves drops out — their posts and comments are hidden, not
--     deleted, and come back if they rejoin. Nothing is editable; the author or
--     the coach deletes.
-- ---------------------------------------------------------------------------
create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text check (char_length(body) <= 1000),
  card jsonb check (card is null or (octet_length(card::text) <= 100000 and card->>'type' in ('workout', 'split', 'exercise'))),
  created_at timestamptz not null default now(),
  check (body is not null or card is not null)
);

-- A shared workout is the whole saved session, so the private parts come off
-- here whatever app sent it: notes, bodyweight, calories, heart rate, times of
-- day. A bodyweight set keeps only what was added to it, and its weight records
-- go, since both would give the bodyweight away. The app does the same first
-- (lib/chatCards.js communityCard): change both.
create or replace function public.card_pick(p jsonb, p_keys text[])
returns jsonb language sql immutable set search_path = public as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
  from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) t(k, v)
  where k = any (p_keys) and jsonb_typeof(v) in ('string', 'number', 'boolean');
$$;

create or replace function public.card_list(p jsonb)
returns setof jsonb language sql immutable set search_path = public as $$
  select v from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality t(v, n)
  where jsonb_typeof(v) = 'object' order by n;
$$;

create or replace function public.community_workout(p_card jsonb)
returns jsonb language sql immutable set search_path = public as $$
  with ex as (
    select e, row_number() over () as n,
      coalesce(e->>'bodyweight' = 'true', false) or exists (select 1 from public.card_list(e->'sets') s where s ? 'bw' or s ? 'added') as own
    from public.card_list(p_card->'session'->'exercises') e
  ), names as (
    select coalesce(array_agg(e->>'name') filter (where own and e->>'name' is not null), '{}') as own from ex
  )
  select jsonb_build_object(
    'type', 'workout',
    'session', public.card_pick(p_card->'session', array['name', 'date', 'unit', 'durationMs']) || jsonb_build_object('exercises', (
      select coalesce(jsonb_agg(
        public.card_pick(e, array['id', 'exerciseId', 'name', 'kind', 'bodyweight', 'supersetId', 'linkedToPrev'])
        || case when e->'cardio' ? 'activity' then jsonb_build_object('cardio', public.card_pick(e->'cardio', array['activity'])) else '{}'::jsonb end
        || jsonb_build_object('sets', (
          select coalesce(jsonb_agg(
            public.card_pick(s, array['id', 'type', 'reps', 'rir', 'added', 'duration', 'distance', 'speed', 'incline', 'watts', 'level', 'stroke']
              || case when e->>'name' = any (names.own) then '{}'::text[] else array['weight'] end)
            || case when jsonb_typeof(s->'left') = 'object' then jsonb_build_object('left', public.card_pick(s->'left', array['weight', 'reps', 'rir'])) else '{}'::jsonb end
            || case when jsonb_typeof(s->'right') = 'object' then jsonb_build_object('right', public.card_pick(s->'right', array['weight', 'reps', 'rir'])) else '{}'::jsonb end
          ), '[]'::jsonb) from public.card_list(e->'sets') s))
        order by n), '[]'::jsonb) from ex)),
    'prs', (
      select coalesce(jsonb_agg(public.card_pick(r, array['kind', 'name', 'value', 'previous', 'laterality'])), '[]'::jsonb)
      from public.card_list(p_card->'prs') r
      where r->>'kind' = 'reps' or not coalesce(r->>'name' = any (names.own), false))
  ) from names;
$$;

create or replace function public.clean_post_card()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.card->>'type' = 'workout' then
    new.card := public.community_workout(new.card);
  end if;
  return new;
end;
$$;
drop trigger if exists clean_post_card on public.community_posts;
create trigger clean_post_card before insert on public.community_posts
  for each row execute function public.clean_post_card();

-- Workouts posted before this (2026-12-25) lose the same parts. The workout in
-- your own log keeps everything.
update public.community_posts set card = public.community_workout(card)
  where card->>'type' = 'workout' and card is distinct from public.community_workout(card);

create index if not exists community_posts_feed_idx on public.community_posts (coach_id, created_at desc);

alter table public.community_posts enable row level security;

-- True while the signed-in user belongs to this coach's community: they're the
-- coach (profiles.is_coach, which the app can't set), or one of their active
-- clients.
create or replace function public.community_member(p_coach uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    (auth.uid() = p_coach and exists (select 1 from public.profiles where id = p_coach and is_coach))
    or exists (
      select 1 from public.coach_links
      where coach_id = p_coach and client_id = auth.uid() and status = 'active'
    )
  );
$$;

-- True while BOTH the signed-in user and `p_author` belong to the community —
-- what every read asks, so someone who left drops out of everyone's feed. Only
-- answers for a member, so it can't be used to look up who coaches whom.
create or replace function public.community_sees(p_coach uuid, p_author uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.community_member(p_coach) and (
    (p_author = p_coach and exists (select 1 from public.profiles where id = p_coach and is_coach))
    or exists (
      select 1 from public.coach_links
      where coach_id = p_coach and client_id = p_author and status = 'active'
    )
  );
$$;

drop policy if exists "Members can view community posts" on public.community_posts;
create policy "Members can view community posts"
  on public.community_posts for select using (public.community_sees(coach_id, author_id));
drop policy if exists "Members can post" on public.community_posts;
create policy "Members can post"
  on public.community_posts for insert with check (author_id = auth.uid() and public.community_member(coach_id));
drop policy if exists "Authors and the coach can delete posts" on public.community_posts;
create policy "Authors and the coach can delete posts"
  on public.community_posts for delete using (author_id = auth.uid() or coach_id = auth.uid());

-- A post the signed-in user can see.
create or replace function public.community_post_visible(p_post uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.community_posts p
    where p.id = p_post and public.community_sees(p.coach_id, p.author_id)
  );
$$;

-- REACTIONS — one emoji per person per post; picking another replaces it.
create table if not exists public.post_reactions (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

alter table public.post_reactions enable row level security;

drop policy if exists "Members can view post reactions" on public.post_reactions;
create policy "Members can view post reactions"
  on public.post_reactions for select using (public.community_post_visible(post_id));
drop policy if exists "Members can react to posts" on public.post_reactions;
create policy "Members can react to posts"
  on public.post_reactions for insert with check (user_id = auth.uid() and public.community_post_visible(post_id));
drop policy if exists "Members can change their post reaction" on public.post_reactions;
create policy "Members can change their post reaction"
  on public.post_reactions for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.community_post_visible(post_id));
drop policy if exists "Members can remove their post reaction" on public.post_reactions;
create policy "Members can remove their post reaction"
  on public.post_reactions for delete using (user_id = auth.uid());

-- COMMENTS — short text under a post.
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists post_comments_post_idx on public.post_comments (post_id, created_at);

alter table public.post_comments enable row level security;

-- A comment the signed-in user can see: its post is visible and its author is
-- still in the community.
create or replace function public.community_comment_visible(p_post uuid, p_author uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.community_posts p
    where p.id = p_post
      and public.community_sees(p.coach_id, p.author_id)
      and public.community_sees(p.coach_id, p_author)
  );
$$;

-- The coach of the community a post is in (for someone who can see the post).
create or replace function public.community_post_coach(p_post uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select coach_id from public.community_posts
  where id = p_post and public.community_sees(coach_id, author_id);
$$;

drop policy if exists "Members can view comments" on public.post_comments;
create policy "Members can view comments"
  on public.post_comments for select using (public.community_comment_visible(post_id, author_id));
drop policy if exists "Members can comment" on public.post_comments;
create policy "Members can comment"
  on public.post_comments for insert with check (author_id = auth.uid() and public.community_post_visible(post_id));
drop policy if exists "Authors and the coach can delete comments" on public.post_comments;
create policy "Authors and the coach can delete comments"
  on public.post_comments for delete using (author_id = auth.uid() or public.community_post_coach(post_id) = auth.uid());

-- Names in the feed. Clients can't read each other's profiles, so this hands
-- out just the nickname — for the signed-in member only, and only for people
-- who've posted or commented (a client who just reads is never named).
create or replace function public.community_names(p_coach uuid)
returns table (id uuid, name text, is_coach boolean)
language sql stable security definer set search_path = public as $$
  select p.id,
    case when p.id = p_coach then public.coach_name(p.id) else nullif(trim(p.display_name), '') end,
    p.id = p_coach
  from public.profiles p
  where public.community_sees(p_coach, p.id)
    and (
      p.id = p_coach
      or exists (select 1 from public.community_posts cp where cp.coach_id = p_coach and cp.author_id = p.id)
      or exists (
        select 1 from public.post_comments c join public.community_posts cp on cp.id = c.post_id
        where cp.coach_id = p_coach and c.author_id = p.id
      )
    );
$$;

-- Live feed (Realtime applies the select policies above). Added only once.
do $$
declare t text;
begin
  foreach t in array array['community_posts', 'post_reactions', 'post_comments'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2l) DASHBOARD-PHOTOS — the pictures on someone's Photos card. Private to their
--     owner, a coach included. Path: <user_id>/<file>. The app shrinks every
--     photo under 1 MB first; the bucket turns away anything bigger. Which ones
--     show, their order and crop: profiles.dashboard_photos.
--     The card holds 5. The server's cap is 10 files, which leaves room for a
--     swap in progress and a delete that failed (the app clears those up).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dashboard-photos', 'dashboard-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Security definer, because a policy on storage.objects can't count the rows
-- of storage.objects itself (Postgres calls that infinite recursion).
create or replace function public.can_add_dashboard_photo(p_folder text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
    and auth.uid()::text = p_folder
    and (
      select count(*) from storage.objects
      where bucket_id = 'dashboard-photos' and (storage.foldername(name))[1] = p_folder
    ) < 10;
$$;

drop policy if exists "Users can view their dashboard photos" on storage.objects;
create policy "Users can view their dashboard photos"
  on storage.objects for select using (
    bucket_id = 'dashboard-photos' and (storage.foldername(name))[1] = auth.uid()::text
  );
drop policy if exists "Users can add dashboard photos" on storage.objects;
create policy "Users can add dashboard photos"
  on storage.objects for insert with check (
    bucket_id = 'dashboard-photos' and public.can_add_dashboard_photo((storage.foldername(name))[1])
  );
drop policy if exists "Users can delete their dashboard photos" on storage.objects;
create policy "Users can delete their dashboard photos"
  on storage.objects for delete using (
    bucket_id = 'dashboard-photos' and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 2m) FRIENDS — two accounts that agreed to see a little of each other's
--     training, and to text. Nothing to do with coaching: being a friend never
--     opens anything in 2i, and the coach sees none of this.
--
--     How it starts: one person makes a link that works once, for 7 days; the
--     other accepts it; the first CONFIRMS who that was. Only then is it
--     active, with nothing shared until each switches something on.
--
--     A friend gets NO policy on sessions, programs or profiles. They read
--     through the functions below, which build a copy field by field, so a new
--     field in the app stays private until someone adds it here. Never in it:
--     bodyweight (a pull-up's saved weight includes it: only the added weight
--     goes), effort, heart rate, calories, times of day, notes, injuries, and a
--     split the coach sent.
--
--     A weekly goal is the one thing two friends can do together: each a number
--     of training days, asked by one and accepted by the other. While it's on,
--     both see each other's count for the week, whatever their switches say:
--     the count, never which days or what they did.
--
--     Removing or blocking deletes the friendship and its messages for both.
-- ---------------------------------------------------------------------------
create table if not exists public.friend_invites (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references auth.users(id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz
);
create index if not exists friend_invites_from_idx on public.friend_invites (from_id, created_at desc);

-- What each side shares: any of activity, workouts, records, split.
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references auth.users(id) on delete cascade,
  friend_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active')),
  inviter_shares text[] not null default '{}' check (inviter_shares <@ array['activity', 'workouts', 'records', 'split']),
  friend_shares text[] not null default '{}' check (friend_shares <@ array['activity', 'workouts', 'records', 'split']),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  check (inviter_id <> friend_id)
);
create unique index if not exists friendships_pair_idx
  on public.friendships (least(inviter_id, friend_id), greatest(inviter_id, friend_id));
create index if not exists friendships_inviter_idx on public.friendships (inviter_id);
create index if not exists friendships_friend_idx on public.friendships (friend_id);

-- The weekly goal: who asked, each side's days a week, and the Monday it was
-- accepted (null: still only asked). All null: no goal.
alter table public.friendships add column if not exists goal_by uuid;
alter table public.friendships add column if not exists inviter_goal int check (inviter_goal between 1 and 7);
alter table public.friendships add column if not exists friend_goal int check (friend_goal between 1 and 7);
alter table public.friendships add column if not exists goal_week date;
-- The weekly cardio goal, the same way, in minutes. Never calories: together
-- with the minutes they give away someone's bodyweight.
alter table public.friendships add column if not exists cardio_by uuid;
alter table public.friendships add column if not exists inviter_cardio int check (inviter_cardio between 5 and 600);
alter table public.friendships add column if not exists friend_cardio int check (friend_cardio between 5 and 600);
alter table public.friendships add column if not exists cardio_week date;

create table if not exists public.friend_messages (
  id uuid primary key default gen_random_uuid(),
  friendship_id uuid not null references public.friendships(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists friend_messages_chat_idx on public.friend_messages (friendship_id, created_at desc);
create index if not exists friend_messages_sender_idx on public.friend_messages (sender_id, created_at desc);
-- Added 2026-12-25. reply_to: the message this one answers (a deleted original
-- leaves the reply standing). reactions: [{ user_id, emoji }], one per person.
-- On the message itself, so they arrive live with it and need no rule of their
-- own; only friend_send and friend_react write them.
alter table public.friend_messages add column if not exists reply_to uuid references public.friend_messages(id) on delete set null;
alter table public.friend_messages add column if not exists reactions jsonb not null default '[]'::jsonb;
create index if not exists friend_messages_reply_idx on public.friend_messages (reply_to) where reply_to is not null;

create table if not exists public.friend_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  name text,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

-- Read in the Supabase dashboard only: no policy, no function returns it.
create table if not exists public.friend_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_id uuid not null references auth.users(id) on delete cascade,
  reported_name text,
  reason text not null check (reason in ('harassment', 'spam', 'inappropriate', 'other')),
  note text check (char_length(note) <= 500),
  -- The last messages the REPORTED person sent, copied, since blocking deletes
  -- the chat. The reporter's own aren't in it.
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- A friendship that ended, kept 30 days for each side: whoever ends it first
-- can't take away the other's way to report or block. Its id is the
-- friendship's. The messages are the last 20 the OTHER person sent, only ever
-- copied into a report: no policy, and no function returns them.
create table if not exists public.friend_ended (
  id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  other_id uuid not null references auth.users(id) on delete cascade,
  name text,
  messages jsonb not null default '[]'::jsonb,
  ended_at timestamptz not null default now(),
  primary key (user_id, other_id)
);
create index if not exists friend_ended_at_idx on public.friend_ended (ended_at);
alter table public.friend_ended enable row level security;

alter table public.friend_invites enable row level security;
alter table public.friendships enable row level security;
alter table public.friend_messages enable row level security;
alter table public.friend_blocks enable row level security;
alter table public.friend_reports enable row level security;

-- The signed-in user is in this friendship, and it's active.
create or replace function public.friend_member(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.friendships
    where id = p_id and status = 'active' and auth.uid() in (inviter_id, friend_id)
  );
$$;

-- The only policies: see your own friendships and their messages (Realtime
-- needs these), and delete a message you sent. Everything else is a function.
drop policy if exists "Friends can view their friendships" on public.friendships;
create policy "Friends can view their friendships"
  on public.friendships for select using (auth.uid() in (inviter_id, friend_id));
drop policy if exists "Friends can view their messages" on public.friend_messages;
create policy "Friends can view their messages"
  on public.friend_messages for select using (public.friend_member(friendship_id));
drop policy if exists "Senders can delete their friend messages" on public.friend_messages;
create policy "Senders can delete their friend messages"
  on public.friend_messages for delete using (sender_id = auth.uid() and public.friend_member(friendship_id));

-- The name a friend sees: the nickname, never the email. Internal.
create or replace function public.friend_name(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select nullif(left(trim(display_name), 40), '') from public.profiles where id = p_user;
$$;

-- The other person in an ACTIVE friendship, if they share `p_what` with you;
-- null otherwise. Every read of someone's training starts here. Internal.
create or replace function public.friend_sharing(p_id uuid, p_what text)
returns uuid language sql stable security definer set search_path = public as $$
  select case when inviter_id = auth.uid() then friend_id else inviter_id end
  from public.friendships
  where id = p_id and status = 'active' and (
    (inviter_id = auth.uid() and p_what = any (friend_shares))
    or (friend_id = auth.uid() and p_what = any (inviter_shares))
  );
$$;

-- ---- Inviting ----

create or replace function public.friend_invite_create()
returns json language plpgsql security definer set search_path = public as $$
declare
  i public.friend_invites;
begin
  if auth.uid() is null then
    raise exception 'sign_in';
  end if;
  if public.friend_name(auth.uid()) is null then
    raise exception 'name_needed';
  end if;
  -- Tidies as it goes, and keeps at most 20 open links.
  delete from public.friend_invites
    where from_id = auth.uid() and (expires_at < now() - interval '30 days' or used_at < now() - interval '30 days');
  delete from public.friend_invites where id in (
    select id from public.friend_invites
    where from_id = auth.uid() and used_at is null
    order by created_at desc offset 19
  );
  -- gen_random_uuid() is 122 random bits: unguessable.
  insert into public.friend_invites (from_id, code)
    values (auth.uid(), replace(gen_random_uuid()::text, '-', ''))
    returning * into i;
  return json_build_object('code', i.code, 'expires_at', i.expires_at);
end;
$$;

create or replace function public.friend_invites_cancel()
returns void language sql security definer set search_path = public as $$
  delete from public.friend_invites where from_id = auth.uid() and used_at is null;
$$;

-- What the invite page shows. Callable signed out, so it can say who's asking
-- before the log-in. A blocked link looks like one that never existed.
create or replace function public.friend_invite_info(p_code text)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  i public.friend_invites;
  f public.friendships;
begin
  select * into i from public.friend_invites where code = p_code;
  if not found or exists (
    select 1 from public.friend_blocks
    where (blocker_id = i.from_id and blocked_id = auth.uid()) or (blocker_id = auth.uid() and blocked_id = i.from_id)
  ) then
    return json_build_object('state', 'invalid');
  end if;
  if i.from_id = auth.uid() then
    return json_build_object('state', 'self');
  end if;
  select * into f from public.friendships
    where auth.uid() in (inviter_id, friend_id) and i.from_id in (inviter_id, friend_id);
  if found and (f.status = 'active' or f.friend_id = auth.uid()) then
    return json_build_object('state', case f.status when 'active' then 'friends' else 'waiting' end, 'id', f.id, 'name', public.friend_name(i.from_id));
  end if;
  return json_build_object(
    'state', case when i.used_at is not null then 'used' when i.expires_at < now() then 'expired' else 'open' end,
    'name', case when i.used_at is null and i.expires_at >= now() then public.friend_name(i.from_id) end
  );
end;
$$;

-- Accept a link: uses it up and asks its maker to confirm. If they had already
-- accepted one of yours, you both said yes, so it's active straight away.
create or replace function public.friend_invite_accept(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  i public.friend_invites;
  f public.friendships;
begin
  if me is null then
    raise exception 'sign_in';
  end if;
  if public.friend_name(me) is null then
    raise exception 'name_needed';
  end if;
  select * into i from public.friend_invites where code = p_code for update;
  if not found or i.used_at is not null or i.expires_at < now() or i.from_id = me or exists (
    select 1 from public.friend_blocks
    where (blocker_id = i.from_id and blocked_id = me) or (blocker_id = me and blocked_id = i.from_id)
  ) then
    raise exception 'invite_invalid';
  end if;
  select * into f from public.friendships
    where me in (inviter_id, friend_id) and i.from_id in (inviter_id, friend_id) for update;
  if found then
    if f.status = 'pending' and f.inviter_id = me then
      update public.friendships set status = 'active', confirmed_at = now() where id = f.id returning * into f;
      update public.friend_invites set used_at = now() where id = i.id;
    end if;
    return json_build_object('id', f.id, 'status', f.status);
  end if;
  if (select count(*) from public.friendships where me in (inviter_id, friend_id)) >= 100
    or (select count(*) from public.friendships where i.from_id in (inviter_id, friend_id)) >= 100 then
    raise exception 'too_many';
  end if;
  update public.friend_invites set used_at = now() where id = i.id;
  insert into public.friendships (inviter_id, friend_id) values (i.from_id, me) returning * into f;
  return json_build_object('id', f.id, 'status', f.status);
end;
$$;

-- Only the person whose link it was can confirm.
create or replace function public.friend_confirm(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.friendships set status = 'active', confirmed_at = now()
    where id = p_id and status = 'pending' and inviter_id = auth.uid();
  return found;
end;
$$;

-- ---- Ending ----

-- The last 20 messages one person sent in a chat. Internal.
create or replace function public.friend_said(p_id uuid, p_who uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('body', m.body, 'at', m.created_at) order by m.created_at), '[]'::jsonb)
  from (
    select body, created_at from public.friend_messages
    where friendship_id = p_id and sender_id = p_who
    order by created_at desc limit 20
  ) m;
$$;

-- Deletes a friendship you're in, leaving each side the way to report or block
-- (friend_ended). A request nobody confirmed leaves nothing. Internal.
create or replace function public.friend_end(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  f public.friendships;
begin
  delete from public.friend_ended where ended_at < now() - interval '30 days';
  select * into f from public.friendships where id = p_id and auth.uid() in (inviter_id, friend_id) for update;
  if not found then
    return;
  end if;
  if f.status = 'active' then
    insert into public.friend_ended (id, user_id, other_id, name, messages) values
      (f.id, f.inviter_id, f.friend_id, public.friend_name(f.friend_id), public.friend_said(f.id, f.friend_id)),
      (f.id, f.friend_id, f.inviter_id, public.friend_name(f.inviter_id), public.friend_said(f.id, f.inviter_id))
    on conflict (user_id, other_id) do update
      set id = excluded.id, name = excluded.name, messages = excluded.messages, ended_at = now();
  end if;
  delete from public.friendships where id = f.id;
end;
$$;

-- The other person in a friendship of yours, also one that ended less than 30
-- days ago. Internal.
create or replace function public.friend_other(p_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(
    (select case when inviter_id = auth.uid() then friend_id else inviter_id end
      from public.friendships where id = p_id and auth.uid() in (inviter_id, friend_id)),
    (select other_id from public.friend_ended
      where id = p_id and user_id = auth.uid() and ended_at > now() - interval '30 days')
  );
$$;

-- Remove a friend, turn a request down, or take your own back.
create or replace function public.friend_remove(p_id uuid)
returns void language sql security definer set search_path = public as $$
  select public.friend_end(p_id);
$$;

create or replace function public.friend_block(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  other uuid := public.friend_other(p_id);
begin
  if other is null then
    return false;
  end if;
  insert into public.friend_blocks (blocker_id, blocked_id, name)
    values (auth.uid(), other, public.friend_name(other)) on conflict do nothing;
  -- By person, not by id: they may have connected again since.
  perform public.friend_end(id) from public.friendships
    where auth.uid() in (inviter_id, friend_id) and other in (inviter_id, friend_id);
  delete from public.friend_ended where user_id = auth.uid() and other_id = other;
  return true;
end;
$$;

create or replace function public.friend_unblock(p_user uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.friend_blocks where blocker_id = auth.uid() and blocked_id = p_user;
$$;

-- Reports also block: nobody reports someone to keep hearing from them.
create or replace function public.friend_report(p_id uuid, p_reason text, p_note text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  other uuid := public.friend_other(p_id);
begin
  if other is null then
    return false;
  end if;
  if (select count(*) from public.friend_reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'too_many';
  end if;
  insert into public.friend_reports (reporter_id, reported_id, reported_name, reason, note, messages)
    values (auth.uid(), other, public.friend_name(other), p_reason, nullif(left(trim(p_note), 500), ''), coalesce(
      (select messages from public.friend_ended where id = p_id and user_id = auth.uid()),
      public.friend_said(p_id, other)));
  return public.friend_block(p_id);
end;
$$;

-- ---- Sharing ----

-- Your own side only. The table's check turns away anything not on the list.
create or replace function public.friend_set_shares(p_id uuid, p_shares text[])
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_shares is null or array_position(p_shares, null) is not null or coalesce(array_length(p_shares, 1), 0) > 4 then
    raise exception 'bad_shares';
  end if;
  update public.friendships set
      inviter_shares = case when inviter_id = auth.uid() then p_shares else inviter_shares end,
      friend_shares = case when friend_id = auth.uid() then p_shares else friend_shares end
    where id = p_id and status = 'active' and auth.uid() in (inviter_id, friend_id);
  return found;
end;
$$;

-- "Today" is the asker's, a day either side of the server's at most.
create or replace function public.friend_today(p_today date)
returns date language sql stable set search_path = public as $$
  select least(greatest(coalesce(p_today, current_date), current_date - 1), current_date + 1);
$$;

-- Last training day and weeks in a row (Mon–Sun; this week only counts once
-- it's trained, as in lib/dashboard.js weeklyStreak). Sessions are saved at
-- noon where they were logged, so the UTC date is their day. Internal.
create or replace function public.friend_activity_of(p_owner uuid, p_today date)
returns json language sql stable security definer set search_path = public as $$
  with days as (
    select distinct (date at time zone 'UTC')::date as d from public.sessions
    where user_id = p_owner and (date at time zone 'UTC')::date <= p_today
  ), weeks as (
    select distinct date_trunc('week', d)::date as w from days
  ), runs as (
    select w, w + (row_number() over (order by w desc))::int * 7 as run from weeks
  ), newest as (
    select w, run from runs order by w desc limit 1
  )
  select json_build_object(
    'last_day', (select max(d) from days),
    'streak', case when (select w from newest) >= date_trunc('week', p_today)::date - 7
      then (select count(*) from runs where run = (select run from newest)) else 0 end
  );
$$;

-- A number out of a logged field, which may be '', text or missing.
create or replace function public.friend_num(p text)
returns numeric language sql immutable set search_path = public as $$
  select case when p ~ '^-?[0-9]{1,6}(\.[0-9]{1,6})?$' then p::numeric end;
$$;

-- The day a phone's midnight (in milliseconds) stands for. Its own midnight, not
-- UTC's, so twelve hours on is the same date nearly everywhere.
create or replace function public.friend_day(p text)
returns date language sql immutable set search_path = public as $$
  select case when p ~ '^[0-9]{12,14}$' then (to_timestamp(p::bigint / 1000.0) at time zone 'UTC' + interval '12 hours')::date end;
$$;

-- One logged set, as a friend sees it: weight and reps, or time and distance.
-- `added` in place of the weight wherever bodyweight is part of it.
create or replace function public.friend_set(p_set jsonb, p_cardio boolean, p_bodyweight boolean)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object('type', case when p_set->>'type' in ('warmup', 'backoff') then p_set->>'type' end) ||
    case
      when p_cardio then jsonb_build_object('duration', public.friend_num(p_set->>'duration'), 'distance', public.friend_num(p_set->>'distance'))
      when p_bodyweight or p_set ? 'bw' or p_set ? 'added' then
        jsonb_build_object('added', coalesce(public.friend_num(p_set->>'added'), 0), 'reps', public.friend_num(p_set->>'reps'))
      when jsonb_typeof(p_set->'left') = 'object' or jsonb_typeof(p_set->'right') = 'object' then jsonb_build_object(
        'left', jsonb_build_object('weight', public.friend_num(p_set->'left'->>'weight'), 'reps', public.friend_num(p_set->'left'->>'reps')),
        'right', jsonb_build_object('weight', public.friend_num(p_set->'right'->>'weight'), 'reps', public.friend_num(p_set->'right'->>'reps')))
      else jsonb_build_object('weight', public.friend_num(p_set->>'weight'), 'reps', public.friend_num(p_set->>'reps'))
    end);
$$;

create or replace function public.friend_exercises(p_exercises jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', left(e->>'name', 80),
    'kind', case when e->>'kind' = 'cardio' then 'cardio' else 'strength' end,
    'sets', (select coalesce(jsonb_agg(public.friend_set(s, coalesce(e->>'kind' = 'cardio', false), coalesce(e->>'bodyweight' = 'true', false)) order by n), '[]'::jsonb)
      from jsonb_array_elements(case when jsonb_typeof(e->'sets') = 'array' then e->'sets' else '[]'::jsonb end) with ordinality t(s, n)
      where jsonb_typeof(s) = 'object')
  ) order by i), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_exercises) = 'array' then p_exercises else '[]'::jsonb end) with ordinality x(e, i)
  where jsonb_typeof(e) = 'object';
$$;

-- A friend's workouts, newest first, 10 at a time. Null: not shared with you.
create or replace function public.friend_workouts(p_id uuid, p_skip int default 0)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  owner uuid := public.friend_sharing(p_id, 'workouts');
begin
  if owner is null then
    return null;
  end if;
  return coalesce((select json_agg(json_build_object(
      'id', s.id, 'day', (s.date at time zone 'UTC')::date, 'name', left(s.name, 60), 'unit', s.unit,
      'exercises', public.friend_exercises(s.exercises)
    ) order by s.date desc, s.id)
    from (
      select * from public.sessions where user_id = owner
      order by date desc, id limit 10 offset greatest(coalesce(p_skip, 0), 0)
    ) s), '[]'::json);
end;
$$;

-- A friend's heaviest set of each lift, the most recent first. One-sided sets
-- are their own record. Bodyweight lifts count the added weight, then reps.
create or replace function public.friend_records(p_id uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  owner uuid := public.friend_sharing(p_id, 'records');
begin
  if owner is null then
    return null;
  end if;
  return coalesce((
    with sets as (
      select trim(e->>'name') as name, s.unit, (s.date at time zone 'UTC')::date as day,
        public.friend_set(t, false, coalesce(e->>'bodyweight' = 'true', false)) as v
      from public.sessions s
      cross join lateral jsonb_array_elements(case when jsonb_typeof(s.exercises) = 'array' then s.exercises else '[]'::jsonb end) e
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e->'sets') = 'array' then e->'sets' else '[]'::jsonb end) t
      where s.user_id = owner and e->>'kind' is distinct from 'cardio' and t->>'type' is distinct from 'warmup'
    ), sides as (
      select name, unit, day, v ? 'added' as bodyweight, false as one_side,
        coalesce(v->>'added', v->>'weight')::numeric as weight, (v->>'reps')::numeric as reps
      from sets where not v ? 'left'
      union all
      select name, unit, day, false, true, (v->side->>'weight')::numeric, (v->side->>'reps')::numeric
      from sets cross join unnest(array['left', 'right']) side where v ? 'left'
    ), best as (
      select distinct on (lower(name), one_side) *
      from sides
      where reps >= 1 and coalesce(name, '') <> '' and (bodyweight or weight > 0)
      order by lower(name), one_side, weight * case when unit = 'lbs' then 0.45359237 else 1 end desc, reps desc, day
    )
    select json_agg(json_build_object(
      'name', left(name, 80), 'unit', unit, 'day', day, 'weight', weight, 'reps', reps,
      'bodyweight', bodyweight, 'one_side', one_side
    ) order by day desc, name)
    from (select * from best order by day desc, name limit 30) b
  ), '[]'::json);
end;
$$;

-- A friend's current split and which day is up. A split their coach sent isn't
-- theirs to pass on: that answers { hidden: true }, as does having none.
create or replace function public.friend_split(p_id uuid, p_today date default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  owner uuid := public.friend_sharing(p_id, 'split');
  today date := public.friend_today(p_today);
  d jsonb;
  p jsonb;
  days jsonb;
  n int;
  i int;
  stamp date;
  at date;
  weekly boolean;
  on_days int[];
  dow int;
  picked text;
  resting boolean := false;
  rest_at int;
begin
  if owner is null then
    return null;
  end if;
  select data into d from public.programs where user_id = owner;
  if jsonb_typeof(d->'programs') = 'array' then
    select x into p from jsonb_array_elements(d->'programs') x where x->>'id' = d->>'activeId' limit 1;
  else
    p := d;
  end if;
  days := p->'days';
  if p is null or jsonb_typeof(days) is distinct from 'array' or jsonb_array_length(days) = 0
    or coalesce(jsonb_typeof(p->'coach'), 'null') <> 'null'
    or exists (select 1 from public.coach_programs c where c.client_id = owner and c.id::text = p->>'id') then
    return json_build_object('hidden', true);
  end if;

  -- Which day is up: lib/program.js todayPlan, without sick days (private).
  n := jsonb_array_length(days);
  weekly := n = 7 and coalesce(p->>'schedule', '') <> 'rotating';
  at := today;
  if weekly then
    i := extract(isodow from today)::int - 1;
  else
    i := mod(greatest(coalesce(public.friend_num(p->>'pointer'), 0), 0)::int, n);
    stamp := least(public.friend_day(p->>'lastAdvancedAt'), today);
    if public.friend_day(p->>'lastAdvancedAt') is not null then
      if stamp = today then
        at := today + 1;
      else
        for step in 1..least(today - stamp - 1, 400) loop
          exit when days->i->>'kind' is distinct from 'rest';
          i := mod(i + 1, n);
        end loop;
      end if;
    end if;
    -- Workouts taking turns on fixed weekdays (program.js upNextDay): the one
    -- that's up on a day they train, else that weekday's rest day.
    if p->>'schedule' = 'rotating' and jsonb_typeof(p->'weekdays') = 'array' then
      select array_agg(w::int) into on_days
        from jsonb_array_elements_text(p->'weekdays') w where w ~ '^[0-6]$';
    end if;
    if on_days is not null and exists (select 1 from jsonb_array_elements(days) x where x->>'kind' is distinct from 'rest') then
      for step in 1..n loop
        exit when days->i->>'kind' is distinct from 'rest';
        i := mod(i + 1, n);
      end loop;
      -- Today picked as a rest day, unless its cardio is done: then it's tomorrow.
      if jsonb_typeof(p->'restedOn') = 'array' then
        select x->>'dayId' into picked from jsonb_array_elements(p->'restedOn') x where public.friend_day(x->>'date') = today limit 1;
        resting := found;
      end if;
      if jsonb_typeof(p->'advances') = 'array' and (resting or not (extract(isodow from today)::int - 1 = any(on_days)
        or coalesce(public.friend_day(p->>'trainToday') = today, false))) then
        if exists (select 1 from jsonb_array_elements(p->'advances') a join jsonb_array_elements(days) x on x->>'id' = a->>'dayId'
          where x->>'kind' = 'rest' and public.friend_day(a->>'date') = today) then
          resting := false;
          at := today + 1;
        end if;
      end if;
      if resting then
        at := today;
      end if;
      for step in 1..7 loop
        dow := extract(isodow from at)::int - 1;
        exit when not resting and (dow = any(on_days) or (at = today and coalesce(public.friend_day(p->>'trainToday') = today, false)));
        -- The rest days stand for the weekdays off, in order.
        select r.pos::int - 1 into rest_at from (
          select x->>'id' as id, pos, row_number() over (order by pos) as nth
            from jsonb_array_elements(days) with ordinality z(x, pos) where x->>'kind' = 'rest'
        ) r
        where (resting and r.id = picked) or r.nth = (select count(*) + 1 from generate_series(0, dow - 1) w where w <> all(on_days))
        order by (resting and r.id = picked) desc nulls last limit 1;
        if rest_at is not null then
          i := rest_at;
          exit;
        end if;
        resting := false;
        at := at + 1;
      end loop;
    end if;
  end if;

  return json_build_object(
    'name', left(p->>'name', 60),
    'weekly', weekly,
    'next', json_build_object('index', i, 'day', at),
    'weekdays', on_days,
    'days', (select json_agg(json_build_object(
        'name', left(x->>'name', 60),
        'rest', coalesce(x->>'kind' = 'rest', false),
        'exercises', (select coalesce(json_agg(json_build_object(
            'name', left(e->>'name', 80),
            'cardio', coalesce(e->>'kind' = 'cardio', false),
            'sets', public.friend_num(e->>'sets'),
            'low', public.friend_num(e->'repRange'->>'low'),
            'high', public.friend_num(e->'repRange'->>'high')
          ) order by k), '[]'::json)
          from jsonb_array_elements(case when jsonb_typeof(x->'exercises') = 'array' then x->'exercises' else '[]'::jsonb end) with ordinality y(e, k))
      ) order by j)
      from jsonb_array_elements(days) with ordinality z(x, j))
  );
end;
$$;

-- Just the day that's up, for the list. Null: not shared, or nothing to show.
-- Internal.
create or replace function public.friend_next(p_id uuid, p_today date)
returns json language sql stable security definer set search_path = public as $$
  select case when s->'days' is not null then json_build_object(
    'name', s->'days'->((s->'next'->>'index')::int)->>'name',
    'rest', s->'days'->((s->'next'->>'index')::int)->'rest',
    'day', s->'next'->>'day'
  ) end from (select public.friend_split(p_id, p_today) as s) x;
$$;

-- ---- The weekly goal ----

-- Ask for one: your days a week, and theirs. Only where there's none yet.
create or replace function public.friend_goal_ask(p_id uuid, p_mine int, p_theirs int)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_mine is null or p_theirs is null or p_mine not between 1 and 7 or p_theirs not between 1 and 7 then
    raise exception 'bad_goal';
  end if;
  update public.friendships set
      goal_by = auth.uid(),
      goal_week = null,
      inviter_goal = case when inviter_id = auth.uid() then p_mine else p_theirs end,
      friend_goal = case when inviter_id = auth.uid() then p_theirs else p_mine end
    where id = p_id and status = 'active' and auth.uid() in (inviter_id, friend_id) and goal_by is null;
  return found;
end;
$$;

-- Only the one who was asked can accept, and only the numbers they were shown.
create or replace function public.friend_goal_accept(p_id uuid, p_mine int, p_theirs int, p_today date default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.friendships set goal_week = date_trunc('week', public.friend_today(p_today))::date
    where id = p_id and status = 'active' and auth.uid() in (inviter_id, friend_id)
      and goal_by <> auth.uid() and goal_week is null
      and inviter_goal = case when inviter_id = auth.uid() then p_mine else p_theirs end
      and friend_goal = case when inviter_id = auth.uid() then p_theirs else p_mine end;
  return found;
end;
$$;

-- Say no, take the question back, or stop: either side, any time.
create or replace function public.friend_goal_stop(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.friendships set goal_by = null, goal_week = null, inviter_goal = null, friend_goal = null
    where id = p_id and auth.uid() in (inviter_id, friend_id);
$$;

-- The goal as the asker sees it. Counts are days trained (two workouts in a day
-- are one), only from the week it was accepted. `weeks`: how many in a row you
-- both made it; this week only counts once you have. Internal.
create or replace function public.friend_goal_of(p_id uuid, p_today date)
returns json language sql stable security definer set search_path = public as $$
  with f as (
    select *, inviter_id = auth.uid() as i_invited, date_trunc('week', p_today)::date as monday
    from public.friendships
    where id = p_id and status = 'active' and auth.uid() in (inviter_id, friend_id) and goal_by is not null
  ), counts as (
    select s.user_id, date_trunc('week', (s.date at time zone 'UTC')::date)::date as w,
      count(distinct (s.date at time zone 'UTC')::date) as n
    from f join public.sessions s on s.user_id in (f.inviter_id, f.friend_id)
    where (s.date at time zone 'UTC')::date between f.goal_week and p_today
    group by 1, 2
  ), made as (
    select a.w, a.w + (row_number() over (order by a.w desc))::int * 7 as run
    from f
    join counts a on a.user_id = f.inviter_id and a.n >= f.inviter_goal
    join counts b on b.user_id = f.friend_id and b.w = a.w and b.n >= f.friend_goal
  ), newest as (
    select w, run from made order by w desc limit 1
  )
  select json_build_object(
    'state', case when f.goal_week is not null then 'on' when f.goal_by = auth.uid() then 'sent' else 'asked' end,
    'mine', case when i_invited then inviter_goal else friend_goal end,
    'theirs', case when i_invited then friend_goal else inviter_goal end,
    'my_days', case when goal_week is not null then coalesce((select n from counts where user_id = auth.uid() and w = monday), 0) end,
    'their_days', case when goal_week is not null then coalesce((select n from counts where user_id <> auth.uid() and w = monday), 0) end,
    'weeks', case when goal_week is not null and (select w from newest) >= monday - 7
      then (select count(*) from made where run = (select run from newest)) else 0 end
  ) from f;
$$;

-- ---- The weekly cardio goal ----
-- Asked, accepted and stopped like the one above, in minutes of cardio a week.

create or replace function public.friend_cardio_ask(p_id uuid, p_mine int, p_theirs int)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_mine is null or p_theirs is null or p_mine not between 5 and 600 or p_theirs not between 5 and 600 then
    raise exception 'bad_goal';
  end if;
  update public.friendships set
      cardio_by = auth.uid(),
      cardio_week = null,
      inviter_cardio = case when inviter_id = auth.uid() then p_mine else p_theirs end,
      friend_cardio = case when inviter_id = auth.uid() then p_theirs else p_mine end
    where id = p_id and status = 'active' and auth.uid() in (inviter_id, friend_id) and cardio_by is null;
  return found;
end;
$$;

create or replace function public.friend_cardio_accept(p_id uuid, p_mine int, p_theirs int, p_today date default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.friendships set cardio_week = date_trunc('week', public.friend_today(p_today))::date
    where id = p_id and status = 'active' and auth.uid() in (inviter_id, friend_id)
      and cardio_by <> auth.uid() and cardio_week is null
      and inviter_cardio = case when inviter_id = auth.uid() then p_mine else p_theirs end
      and friend_cardio = case when inviter_id = auth.uid() then p_theirs else p_mine end;
  return found;
end;
$$;

create or replace function public.friend_cardio_stop(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.friendships set cardio_by = null, cardio_week = null, inviter_cardio = null, friend_cardio = null
    where id = p_id and auth.uid() in (inviter_id, friend_id);
$$;

-- Minutes of cardio in one session's exercises, no more than a day a set: made-up
-- numbers once added up to more than an int holds, and took the other person's
-- whole friends page down. Internal.
create or replace function public.friend_cardio_minutes(p_exercises jsonb)
returns numeric language sql immutable set search_path = public as $$
  select coalesce(sum(least(greatest(public.friend_num(s->>'duration'), 0), 1440)), 0)
  from jsonb_array_elements(case when jsonb_typeof(p_exercises) = 'array' then p_exercises else '[]'::jsonb end) e,
    jsonb_array_elements(case when jsonb_typeof(e->'sets') = 'array' then e->'sets' else '[]'::jsonb end) s
  where e->>'kind' = 'cardio';
$$;

-- The goal as the asker sees it: like friend_goal_of, adding up minutes.
-- Internal.
create or replace function public.friend_cardio_of(p_id uuid, p_today date)
returns json language sql stable security definer set search_path = public as $$
  with f as (
    select *, inviter_id = auth.uid() as i_invited, date_trunc('week', p_today)::date as monday
    from public.friendships
    where id = p_id and status = 'active' and auth.uid() in (inviter_id, friend_id) and cardio_by is not null
  ), counts as (
    select s.user_id, date_trunc('week', (s.date at time zone 'UTC')::date)::date as w,
      least(round(sum(public.friend_cardio_minutes(s.exercises))), 100000)::int as n
    from f join public.sessions s on s.user_id in (f.inviter_id, f.friend_id)
    where (s.date at time zone 'UTC')::date between f.cardio_week and p_today
    group by 1, 2
  ), made as (
    select a.w, a.w + (row_number() over (order by a.w desc))::int * 7 as run
    from f
    join counts a on a.user_id = f.inviter_id and a.n >= f.inviter_cardio
    join counts b on b.user_id = f.friend_id and b.w = a.w and b.n >= f.friend_cardio
  ), newest as (
    select w, run from made order by w desc limit 1
  )
  select json_build_object(
    'state', case when f.cardio_week is not null then 'on' when f.cardio_by = auth.uid() then 'sent' else 'asked' end,
    'mine', case when i_invited then inviter_cardio else friend_cardio end,
    'theirs', case when i_invited then friend_cardio else inviter_cardio end,
    'my_minutes', case when cardio_week is not null then coalesce((select n from counts where user_id = auth.uid() and w = monday), 0) end,
    'their_minutes', case when cardio_week is not null then coalesce((select n from counts where user_id <> auth.uid() and w = monday), 0) end,
    'weeks', case when cardio_week is not null and (select w from newest) >= monday - 7
      then (select count(*) from made where run = (select run from newest)) else 0 end
  ) from f;
$$;

-- Everything the friends page needs, in one go.
create or replace function public.friends_list(p_today date default null)
returns json language sql stable security definer set search_path = public as $$
  with mine as (
    select f.*,
      f.inviter_id = auth.uid() as i_invited,
      case when f.inviter_id = auth.uid() then f.friend_id else f.inviter_id end as other,
      case when f.inviter_id = auth.uid() then f.inviter_shares else f.friend_shares end as my_shares,
      case when f.inviter_id = auth.uid() then f.friend_shares else f.inviter_shares end as their_shares
    from public.friendships f where auth.uid() in (f.inviter_id, f.friend_id)
  )
  select json_build_object(
    'friends', coalesce((select json_agg(json_build_object(
      'id', m.id,
      'name', public.friend_name(m.other),
      'status', case when m.status = 'active' then 'active' when m.i_invited then 'confirm' else 'waiting' end,
      'since', m.confirmed_at,
      'my_shares', m.my_shares,
      'their_shares', case when m.status = 'active' then m.their_shares else '{}' end,
      'activity', case when m.status = 'active' and 'activity' = any (m.their_shares)
        then public.friend_activity_of(m.other, public.friend_today(p_today)) end,
      'next', case when m.status = 'active' and 'split' = any (m.their_shares)
        then public.friend_next(m.id, p_today) end,
      'goal', case when m.status = 'active' then public.friend_goal_of(m.id, public.friend_today(p_today)) end,
      'cardio', case when m.status = 'active' then public.friend_cardio_of(m.id, public.friend_today(p_today)) end,
      'last', (select json_build_object('body', left(x.body, 120), 'mine', x.sender_id = auth.uid(), 'created_at', x.created_at)
        from public.friend_messages x where x.friendship_id = m.id and m.status = 'active' order by x.created_at desc limit 1),
      'unread', (select count(*) from public.friend_messages x
        where x.friendship_id = m.id and m.status = 'active' and x.sender_id <> auth.uid() and x.read_at is null)
    ) order by m.created_at) from mine m), '[]'::json),
    'blocked', coalesce((select json_agg(json_build_object('id', b.blocked_id, 'name', b.name) order by b.created_at)
      from public.friend_blocks b where b.blocker_id = auth.uid()), '[]'::json),
    -- Ended in the last 30 days, unless you're connected again or blocked them.
    -- The same whether they removed or blocked you.
    'past', coalesce((select json_agg(json_build_object('id', e.id, 'name', e.name) order by e.ended_at desc)
      from public.friend_ended e
      where e.user_id = auth.uid() and e.ended_at > now() - interval '30 days'
        and not exists (select 1 from mine m where m.other = e.other_id)
        and not exists (select 1 from public.friend_blocks b where b.blocker_id = auth.uid() and b.blocked_id = e.other_id)), '[]'::json),
    'open_invites', (select count(*) from public.friend_invites
      where from_id = auth.uid() and used_at is null and expires_at >= now())
  );
$$;

-- For the top bar: unread messages, and everything waiting for your yes: people
-- and weekly goals.
create or replace function public.friends_news()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'unread', (select count(*) from public.friend_messages x join public.friendships f on f.id = x.friendship_id
      where auth.uid() in (f.inviter_id, f.friend_id) and f.status = 'active' and x.sender_id <> auth.uid() and x.read_at is null),
    'requests', (select count(*) from public.friendships
      where (inviter_id = auth.uid() and status = 'pending')
        or (auth.uid() in (inviter_id, friend_id) and status = 'active' and goal_by <> auth.uid() and goal_week is null))
      + (select count(*) from public.friendships
      where auth.uid() in (inviter_id, friend_id) and status = 'active' and cardio_by <> auth.uid() and cardio_week is null)
  );
$$;

-- ---- Texting ----

-- p_reply_to: ignored unless it's a message in this same chat.
drop function if exists public.friend_send(uuid, text); -- before replies
create or replace function public.friend_send(p_id uuid, p_body text, p_reply_to uuid default null)
returns public.friend_messages language plpgsql security definer set search_path = public as $$
declare
  m public.friend_messages;
begin
  if not public.friend_member(p_id) then
    raise exception 'not_friends';
  end if;
  -- At most 30 a minute: limit_sends, section 2n.
  insert into public.friend_messages (friendship_id, sender_id, body, reply_to)
    values (p_id, auth.uid(), trim(p_body),
      (select id from public.friend_messages where id = p_reply_to and friendship_id = p_id))
    returning * into m;
  return m;
end;
$$;

-- Your reaction to a message in a chat of yours: one of the app's six (REACTIONS
-- in lib/messages.js), so it can't carry text. Null takes it off.
create or replace function public.friend_react(p_message uuid, p_emoji text default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_emoji is not null and p_emoji <> all (array['👍', '🔥', '💪', '❤️', '😂', '👀']) then
    raise exception 'bad_reaction';
  end if;
  update public.friend_messages m set reactions =
      coalesce((select jsonb_agg(r) from jsonb_array_elements(m.reactions) r where r->>'user_id' <> auth.uid()::text), '[]'::jsonb)
      || case when p_emoji is null then '[]'::jsonb
        else jsonb_build_array(jsonb_build_object('user_id', auth.uid(), 'emoji', p_emoji)) end
    where m.id = p_message and public.friend_member(m.friendship_id);
  return found;
end;
$$;

create or replace function public.friend_read(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.friend_messages set read_at = now()
    where friendship_id = p_id and sender_id <> auth.uid() and read_at is null and public.friend_member(p_id);
$$;

-- Who may call what. Functions are open to everyone until told otherwise: the
-- internal ones close completely, the rest need a signed-in account. Only the
-- invite page's friend_invite_info answers signed out (friend_member stays
-- open because policies call it; it says no to anyone not in the friendship).
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'friend\_%' or p.proname like 'friends\_%')
      and p.proname not in ('friend_member', 'friend_invite_info')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;
grant execute on function
  public.friend_invite_create(), public.friend_invites_cancel(), public.friend_invite_accept(text),
  public.friend_confirm(uuid), public.friend_remove(uuid), public.friend_block(uuid), public.friend_unblock(uuid),
  public.friend_report(uuid, text, text), public.friend_set_shares(uuid, text[]),
  public.friends_list(date), public.friends_news(), public.friend_workouts(uuid, int), public.friend_records(uuid),
  public.friend_split(uuid, date), public.friend_send(uuid, text, uuid), public.friend_react(uuid, text), public.friend_read(uuid),
  public.friend_goal_ask(uuid, int, int), public.friend_goal_accept(uuid, int, int, date), public.friend_goal_stop(uuid),
  public.friend_cardio_ask(uuid, int, int), public.friend_cardio_accept(uuid, int, int, date), public.friend_cardio_stop(uuid)
  to authenticated;

-- Live messages and requests (Realtime applies the select policies above).
do $$
declare t text;
begin
  foreach t in array array['friendships', 'friend_messages'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2n) LIMITS (added 2026-12-24) — so one account can't flood a chat or the
--     community, or fill the storage everyone shares. Far above what a person
--     does by hand. To change one, edit the number and run this file again.
-- ---------------------------------------------------------------------------

-- What was sent, kept apart from the rows themselves: deleting a message or a
-- post doesn't make room for another. Only as long as a limit looks back. No
-- policy: only the trigger below reads and writes it.
create table if not exists public.send_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  sent_at timestamptz not null default now()
);
create index if not exists send_log_idx on public.send_log (user_id, kind, sent_at);
alter table public.send_log enable row level security;

-- At most N new rows per person in so many seconds. Used as a trigger with:
-- N, the seconds.
create or replace function public.limit_sends()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  n int;
begin
  if me is null then
    return new;
  end if;
  -- The database's clock, or a back-dated row would slip past the count.
  new.created_at := now();
  -- One at a time per person, so many at once can't all see "none yet".
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || me::text, 0));
  delete from public.send_log
    where user_id = me and kind = tg_table_name and sent_at <= now() - make_interval(secs => tg_argv[1]::int);
  select count(*) into n from public.send_log where user_id = me and kind = tg_table_name;
  if n >= tg_argv[0]::int then
    raise exception 'too_fast';
  end if;
  insert into public.send_log (user_id, kind) values (me, tg_table_name);
  delete from public.friend_ended where ended_at < now() - interval '30 days'; -- tidied here too
  return new;
end;
$$;

create index if not exists messages_sender_idx on public.messages (sender_id, created_at desc);
create index if not exists community_posts_author_idx on public.community_posts (author_id, created_at desc);
create index if not exists post_comments_author_idx on public.post_comments (author_id, created_at desc);

drop trigger if exists limit_sends on public.messages;
create trigger limit_sends before insert on public.messages
  for each row execute function public.limit_sends('30', '60'); -- 30 a minute
drop trigger if exists limit_sends on public.friend_messages;
create trigger limit_sends before insert on public.friend_messages
  for each row execute function public.limit_sends('30', '60'); -- 30 a minute
drop trigger if exists limit_sends on public.community_posts;
create trigger limit_sends before insert on public.community_posts
  for each row execute function public.limit_sends('10', '3600'); -- 10 an hour
drop trigger if exists limit_sends on public.post_comments;
create trigger limit_sends before insert on public.post_comments
  for each row execute function public.limit_sends('20', '60'); -- 20 a minute

-- Photos and videos in the coach chat: a client can send 40 files a day and keep
-- 300 MB in all (deleting a message frees its file). The coach writes with
-- everyone, so 200 a day and no total. Replaces the upload rule in 2j. Security
-- definer for the same reason as can_add_dashboard_photo.
create or replace function public.can_add_chat_media(p_coach text, p_client text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.chat_member(p_coach, p_client) and (
    select count(*) filter (where created_at > now() - interval '1 day') < case when auth.uid()::text = p_coach then 200 else 40 end
      and (auth.uid()::text = p_coach or coalesce(sum((metadata->>'size')::bigint), 0) < 300 * 1024 * 1024)
    from storage.objects
    where bucket_id = 'chat-media' and owner_id = auth.uid()::text
  );
$$;

drop policy if exists "Chat members can upload chat media" on storage.objects;
create policy "Chat members can upload chat media"
  on storage.objects for insert with check (
    bucket_id = 'chat-media'
    and public.can_add_chat_media((storage.foldername(name))[1], (storage.foldername(name))[2])
  );

-- "Typing…" in the coach chat goes over a PRIVATE Realtime channel called
-- typing:<coach>:<client>: Supabase asks these two policies who may listen and
-- who may send. Only the two people in the chat, while they're linked.
create or replace function public.typing_member(p_topic text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_topic like 'typing:%' and public.chat_member(split_part(p_topic, ':', 2), split_part(p_topic, ':', 3));
$$;

do $$
begin
  drop policy if exists "Chat members can see typing" on realtime.messages;
  create policy "Chat members can see typing"
    on realtime.messages for select to authenticated
    using (extension = 'broadcast' and public.typing_member((select realtime.topic())));
  drop policy if exists "Chat members can send typing" on realtime.messages;
  create policy "Chat members can send typing"
    on realtime.messages for insert to authenticated
    with check (extension = 'broadcast' and public.typing_member((select realtime.topic())));
end;
$$;

-- ---------------------------------------------------------------------------
-- 2o) OWNER AND COACHES (added 2026-12-31) — three roles: user, coach
--     (profiles.is_coach) and the owner (profiles.is_owner, one account, a coach
--     too). The owner gives and takes away coach access, and READS the training
--     of every coach's linked clients. Never writes to any of it, and never sees
--     the chats, the coaches' own card on a client, or cards without a linked
--     account. The invite tells the client before they accept.
-- ---------------------------------------------------------------------------

-- True for the owner about anyone who has a coach right now.
create or replace function public.owner_sees(target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_owner() and exists (
    select 1 from public.coach_links where client_id = target and status = 'active'
  );
$$;

-- "(select is_owner())" is asked once per query, not per row, so nobody else's
-- reads get slower.
do $$
declare
  r record;
begin
  for r in select * from (values
    ('profiles', 'id'), ('sessions', 'user_id'), ('bodyweight_log', 'user_id'), ('weekly_log', 'user_id'),
    ('programs', 'user_id'), ('injuries', 'user_id'), ('day_annotations', 'user_id'), ('checkins', 'user_id'),
    ('coach_notes', 'client_id'), ('coach_targets', 'client_id')
  ) t(tbl, col) loop
    execute format('drop policy if exists "Owner can view coached clients" on public.%I', r.tbl);
    execute format('create policy "Owner can view coached clients" on public.%I for select using ((select public.is_owner()) and public.owner_sees(%I))', r.tbl, r.col);
  end loop;
end;
$$;

-- Every other coach, by name, with their linked clients.
create or replace function public.owner_coaches()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_owner() then
    raise exception 'Only the owner' using errcode = '42501';
  end if;
  return (
    select coalesce(json_agg(json_build_object(
      'id', p.id,
      'name', public.coach_name(p.id),
      'email', u.email,
      'clients', (
        select coalesce(json_agg(json_build_object(
          'id', l.client_id,
          'name', coalesce(nullif(btrim(c.display_name), ''), l.client_name, 'Client'),
          'since', l.accepted_at
        ) order by l.accepted_at desc), '[]'::json)
        from public.coach_links l left join public.profiles c on c.id = l.client_id
        where l.coach_id = p.id and l.status = 'active'
      )
    ) order by lower(public.coach_name(p.id)), p.id), '[]'::json)
    from public.profiles p join auth.users u on u.id = p.id
    where p.is_coach and not p.is_owner
  );
end;
$$;

-- The account behind an email, to check before giving it access. Null when
-- there's none.
create or replace function public.owner_find_user(p_email text)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_owner() then
    raise exception 'Only the owner' using errcode = '42501';
  end if;
  return (
    select json_build_object('id', u.id, 'email', u.email, 'name', nullif(btrim(p.display_name), ''),
      'is_coach', coalesce(p.is_coach, false), 'is_self', u.id = auth.uid())
    from auth.users u left join public.profiles p on p.id = u.id
    where lower(u.email) = lower(btrim(p_email))
    limit 1
  );
end;
$$;

-- Gives or takes away coach access. A new coach needs a nickname: it's what
-- their clients see. Taking it away ends their client links and invites; the
-- clients keep everything of theirs, and may join again if access comes back.
create or replace function public.owner_set_coach(p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then
    raise exception 'Only the owner' using errcode = '42501';
  end if;
  if p_user is null or p_on is null or p_user = auth.uid() then
    raise exception 'Not this account' using errcode = '22023';
  end if;
  if p_on and not exists (select 1 from public.profiles where id = p_user and nullif(btrim(display_name), '') is not null) then
    raise exception 'name_needed' using errcode = '22023';
  end if;
  update public.profiles set is_coach = p_on where id = p_user;
  if not p_on then
    delete from public.coach_join_codes where coach_id = p_user;
    update public.coach_links set status = 'ended', ended_at = now(), ended_by = auth.uid()
      where coach_id = p_user and status in ('pending', 'active');
  end if;
end;
$$;

revoke execute on function public.owner_coaches() from public, anon;
revoke execute on function public.owner_find_user(text) from public, anon;
revoke execute on function public.owner_set_coach(uuid, boolean) from public, anon;
grant execute on function public.owner_coaches() to authenticated;
grant execute on function public.owner_find_user(text) to authenticated;
grant execute on function public.owner_set_coach(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) SHARED_LIFTS — anonymized data for analysis. NO user identity is stored.
--    Signed-in users may contribute (insert), but the app can't read it back
--    (no select policy) — only the Supabase dashboard can, for your analysis.
-- ---------------------------------------------------------------------------
create table if not exists public.shared_lifts (
  id uuid primary key default gen_random_uuid(),
  exercise text not null,
  weight numeric,
  reps int,
  rir int,
  unit text,
  bodyweight numeric,
  sex text,
  logged_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.shared_lifts enable row level security;

drop policy if exists "Authenticated users can contribute anonymized lifts" on public.shared_lifts;
create policy "Authenticated users can contribute anonymized lifts"
  on public.shared_lifts for insert
  with check (auth.uid() is not null);

-- The same limits the contribute-lifts function sets for guests, kept by the
-- table itself (added 2026-12-24), so rows from a signed-in account can't be junk
-- either. "not valid": rows already here are left alone, every new one is checked.
alter table public.shared_lifts drop constraint if exists shared_lifts_sane;
alter table public.shared_lifts add constraint shared_lifts_sane check (
  char_length(btrim(exercise)) between 1 and 60
  and reps is not null and reps between 1 and 100
  and (weight is null or weight between 0 and 1000)
  and (rir is null or rir between 0 and 10)
  and (bodyweight is null or bodyweight between 20 and 400)
  and (unit is null or unit in ('kg', 'lbs'))
  and (sex is null or sex in ('male', 'female'))
) not valid;

-- At most 300 sets a day per account. The rows still say nothing about who sent
-- them: this only counts, and forgets each day's count soon after.
create table if not exists public.shared_lift_counts (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  n int not null,
  primary key (user_id, day)
);

-- No policies: only the function below touches it.
alter table public.shared_lift_counts enable row level security;

create or replace function public.limit_shared_lifts()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  total int;
begin
  if auth.uid() is null then
    return null;
  end if;
  delete from public.shared_lift_counts where day < current_date - 1;
  insert into public.shared_lift_counts as c (user_id, day, n)
    values (auth.uid(), current_date, (select count(*) from added))
    on conflict (user_id, day) do update set n = c.n + excluded.n
    returning n into total;
  if total > 300 then
    raise exception 'too_many_lifts';
  end if;
  return null;
end;
$$;

drop trigger if exists limit_shared_lifts on public.shared_lifts;
create trigger limit_shared_lifts
  after insert on public.shared_lifts
  referencing new table as added
  for each statement execute function public.limit_shared_lifts();

-- ---------------------------------------------------------------------------
-- 4) SUBMISSION_LOG — rate-limiting for guest contributions (via the
--    contribute-lifts edge function). No policies: only the service role
--    (the function) can touch it.
-- ---------------------------------------------------------------------------
create table if not exists public.submission_log (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);

alter table public.submission_log enable row level security;

create index if not exists submission_log_ip_time_idx on public.submission_log (ip_hash, created_at desc);

-- ---------------------------------------------------------------------------
-- 5) DELETE_MY_ACCOUNT — the signed-in user deletes their own account
--    (Profile → Privacy, added 2026-12-17). Deleting the auth.users row takes
--    everything else with it: every table above references auth.users with
--    "on delete cascade". The app removes the user's chat photos/videos
--    and dashboard photos through the Storage API first (Supabase blocks deleting storage files
--    from SQL). A coach can't delete their account here — that would cut off
--    every client. The owner takes their coach access away first (2o).
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if exists (select 1 from public.profiles where id = auth.uid() and is_coach) then
    raise exception 'A coach account can''t be deleted here';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
