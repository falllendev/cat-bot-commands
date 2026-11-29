import { runTick } from "../lib/market.js";

// cron-job.org calls this once an hour:  https://cat-bot-commands.vercel.app/api/tick?key=YOUR_ADMIN_KEY
export default async function handler(req, res) {
  const key = (req.query && req.query.key) || req.headers["x-admin-key"];
  if (!process.env.ADMIN_KEY || key !== process.env.ADMIN_KEY) {
    return res.status(401).json({ ok: false, error: "unauthorized" });
  }
  try {
    const summary = await runTick();
    return res.status(200).json({ ok: true, ...summary });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, error: e.message });
  }
}
