-- Feedback now lives in the reader's Share window and is free-form: one kind, 'note', alongside the old 'bug' and 'idea'.
alter table public.feedback drop constraint if exists feedback_kind_check;
alter table public.feedback add constraint feedback_kind_check check (kind in ('bug','idea','note'));
