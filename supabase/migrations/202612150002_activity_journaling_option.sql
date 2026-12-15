-- Store the editor setting only. Journal entries stay in the student's browser.
alter table public.activities
  add column journaling_enabled boolean not null default false;

-- Preserve the two activities already offered in the local journaling prototype.
update public.activities
set journaling_enabled = true
where (lower(btrim(title)) = 'practice gratitude' and completion_type = 'daily_check_in')
   or (lower(btrim(title)) = 'journal for five minutes' and completion_type = 'timed');
