import { refreshBoard } from "../lib/market.js";
import { jobKeyOk } from "../lib/auth.js";

// Optional: refreshes the leaderboard channel. The board already updates after every
// trade, claim, pet and heist and on every market tick; a cron job here every 5 minutes
// also keeps the passive-income numbers fresh.
//   https://cat-bot-commands.vercel.app/api/board?key=YOUR_TICK_KEY
export default async function handler(req, res) {
  if (!jobKeyOk(req)) return res.status(401).json({ ok: false, error: "unauthorized" });
  try {
    const out = await refreshBoard();
    return res.status(out.skipped ? 400 : 200).json({ ok: !out.skipped, message: out.message });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, error: e.message });
  }
}
