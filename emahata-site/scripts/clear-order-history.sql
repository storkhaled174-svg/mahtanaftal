-- Explicit, one-time operator cleanup for this release only.
-- Verify this timestamp equals Production STATS_RESET_AT before executing.
-- New orders and visitors active since launch survive; no Formcarry/backups touched.
-- Prefer the authenticated dashboard cleanup button, which reads its server cutoff.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
DELETE FROM public.mhatati_orders
WHERE created_at < '2026-12-05T22:06:54.672Z'::timestamptz;
DELETE FROM public.mhatati_visitors
WHERE last_seen < '2026-12-05T22:06:54.672Z'::timestamptz;
SELECT
 (SELECT COUNT(*) FROM public.mhatati_orders WHERE created_at < '2026-12-05T22:06:54.672Z'::timestamptz) AS remaining_old_orders,
 (SELECT COUNT(*) FROM public.mhatati_visitors WHERE last_seen < '2026-12-05T22:06:54.672Z'::timestamptz) AS remaining_old_visitors,
 (SELECT COUNT(*) FROM public.mhatati_orders) AS current_orders,
 (SELECT COUNT(*) FROM public.mhatati_visitors) AS current_visitors;
COMMIT;
-- The first two counts must be zero. New real traffic can increase current counts.
-- Keep technical sequences monotonic; dashboard display numbers start at 1.
