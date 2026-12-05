-- DESTRUCTIVE, ONE-TIME operator action. NOT run by build or application requests.
-- Select the production database connected to mhatati-site / mhatati-orders first.
-- This deletes ALL rows in these two application tables at lock acquisition.
-- New writes wait briefly for COMMIT, then are saved normally. Never rerun after
-- accepting new traffic. No CASCADE: unexpected dependencies cause a safe failure.
-- Formcarry copies, exports, emails and provider backups are NOT erased here.
-- Do not delete the database, integration, schema, configuration or Formcarry form.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
TRUNCATE TABLE ONLY public.mhatati_orders, ONLY public.mhatati_visitors
  CONTINUE IDENTITY RESTRICT;
SELECT
  (SELECT COUNT(*) FROM public.mhatati_orders) AS remaining_orders,
  (SELECT COUNT(*) FROM public.mhatati_visitors) AS remaining_visitors,
  clock_timestamp() AS cleared_at;
COMMIT;
-- Both counts above must be 0. Later real orders/visits may legitimately increase them.
-- Keep technical sequences monotonic; dashboard numbering is already calculated
-- from the visible list. Existing signed links to deleted orders return not found.
