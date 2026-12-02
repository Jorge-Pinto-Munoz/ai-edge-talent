-- AET Platform · Check-in de sesión de Role Enablement con % de avance AI CERT y comentario de la clase. Re-ejecutable.
alter table public.re_session_checkins add column if not exists progress_percent smallint;
alter table public.re_session_checkins drop constraint if exists re_checkins_progress_check;
alter table public.re_session_checkins add constraint re_checkins_progress_check check (progress_percent is null or progress_percent between 0 and 100);
alter table public.re_session_checkins add column if not exists updated_at timestamptz;
-- Comentario sobre la clase: hasta 1000 caracteres (antes 300).
alter table public.re_session_checkins drop constraint if exists re_session_checkins_note_check;
alter table public.re_session_checkins drop constraint if exists re_checkins_note_len;
alter table public.re_session_checkins add constraint re_checkins_note_len check (note is null or char_length(note) <= 1000);
