import { watchMembers, runEventsSafe } from "../lib/market.js";
import { jobKeyOk } from "../lib/auth.js";

// Checks for new members and invite rewards. cron-job.org calls this every 5 minutes:
//   https://cat-bot-commands.vercel.app/api/members?key=YOUR_TICK_KEY
// (the hourly tick does the same check, so joins are still caught hourly without this job)
export default async function handler(req, res) {
  if (!jobKeyOk(req)) return res.status(401).json({ ok: false, error: "unauthorized" });
  try {
    const out = await watchMembers();
    const events = await runEventsSafe();   // 🎄 scheduled event steps (drop parties etc.)
    return res.status(200).json({ ...out, events });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, error: e.message });
  }
}
