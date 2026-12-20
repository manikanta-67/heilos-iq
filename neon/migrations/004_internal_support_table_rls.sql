-- Keep internal coordination tables private at the database boundary.
-- No browser-facing policies are intentionally defined for these tables.
-- Application handlers continue to use the existing server-side database path
-- until the documented Supabase-to-Neon cutover is completed.

ALTER TABLE public.recalliq_api_idempotency ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recalliq_api_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recalliq_hindsight_outbox ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.recalliq_api_idempotency FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON TABLE public.recalliq_api_rate_limits FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON TABLE public.recalliq_hindsight_outbox FROM PUBLIC, anonymous, authenticated;
