import { runTick, refreshBoardSafe, postServerPhotosSafe, runEventsSafe } from "../lib/market.js";
import { jobKeyOk } from "../lib/auth.js";

// cron-job.org calls this once an hour:  https://cat-bot-commands.vercel.app/api/tick?key=YOUR_TICK_KEY
// (YOUR_ADMIN_KEY works too, but a separate TICK_KEY means changing the admin key can't break this job)
export default async function handler(req, res) {
  if (!jobKeyOk(req)) return res.status(401).json({ ok: false, error: "unauthorized" });
  try {
    const summary = await runTick();
    const board = await refreshBoardSafe();
    const otherServers = await postServerPhotosSafe();   // 🌐 hourly photos for servers that ran /setup
    const events = await runEventsSafe();                 // 🎄 scheduled event steps
    return res.status(200).json({ ok: true, ...summary, leaderboard: board.message, otherServers, events });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, error: e.message });
  }
}
