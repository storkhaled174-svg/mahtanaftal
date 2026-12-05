// Launch boundary for the active order list, exports and statistics.
// Reads never delete history; the separate authenticated cleanup is explicit.
function statsResetAt() {
  const value = process.env.STATS_RESET_AT;
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new Error('Invalid STATS_RESET_AT: expected UTC ISO timestamp');
  }
  return new Date(value).toISOString();
}
function countsTowardStats(createdAt, resetAt) {
  return resetAt === null || new Date(createdAt).getTime() >= Date.parse(resetAt);
}
module.exports = { statsResetAt, countsTowardStats };
