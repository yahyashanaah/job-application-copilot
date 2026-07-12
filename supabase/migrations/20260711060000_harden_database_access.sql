revoke all on function public.rls_auto_enable() from public, anon, authenticated;

create index if not exists idx_private_contacts_profile
on public.private_contacts(candidate_profile_id);

create index if not exists idx_resumes_profile
on public.resumes(candidate_profile_id);

create index if not exists idx_saved_jobs_discovery_run
on public.saved_jobs(discovery_run_id);

create index if not exists idx_match_results_saved_job
on public.match_results(saved_job_id);

create index if not exists idx_match_results_profile
on public.match_results(candidate_profile_id);

create index if not exists idx_application_events_saved_job
on public.application_events(saved_job_id);
