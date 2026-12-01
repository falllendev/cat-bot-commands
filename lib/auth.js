// Who may run the market's timed jobs (the market tick and the leaderboard refresh).
// TICK_KEY is a separate key just for cron-job.org, so changing your ADMIN_KEY for the
// website never breaks the market again. Your ADMIN_KEY also still works here.
import crypto from "node:crypto";

function same(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function jobKeyOk(req) {
  const key = (req.query && req.query.key) || req.headers["x-admin-key"];
  if (!key) return false;
  return [process.env.TICK_KEY, process.env.ADMIN_KEY].some((k) => k && same(key, k));
}
