// The website's admin panel talks to this. Every request must carry your ADMIN_KEY
// (header "x-admin-key"), so only you can change coins, cats or settings.
import crypto from "node:crypto";
import * as M from "../lib/market.js";
import { registerCommands } from "./register.js";

export const config = {
  api: {
    bodyParser: false,
  },
};

function getRawBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => { data += chunk; });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

// The key is secret and sent in a header, not a cookie, so any website may *ask*;
// only someone holding the key gets an answer.
function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type, x-admin-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  res.setHeader("Cache-Control", "no-store");
}

function sameSecret(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// The bot's application id, for the "add the bot to another server" link (looked up once)
let cachedAppId = null;
async function appId() {
  if (cachedAppId) return cachedAppId;
  try { cachedAppId = (await M.discord.get("/oauth2/applications/@me"))?.id || null; } catch (e) { /* the link just isn't shown */ }
  return cachedAppId;
}

async function imagesOrEmpty() {
  try { return await M.listImages(); } catch (e) { return []; }
}

// Runs a change to market.json and answers with the fresh picture of everything
async function change(images, message, fn) {
  const out = await M.mutate((m) => {
    const r = fn(m);
    if (r && r.ok) r.state = M.adminSnapshot(m, images);
    return r;
  }, `Admin: ${message}`);
  return out;
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).send("");
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "POST only" });

  const key = req.headers["x-admin-key"];
  if (!process.env.ADMIN_KEY || !key || !sameSecret(key, process.env.ADMIN_KEY)) {
    return res.status(401).json({ ok: false, error: "unauthorized" });
  }

  let body;
  try { body = JSON.parse((await getRawBody(req)) || "{}"); } catch (e) { return res.status(400).json({ ok: false, error: "Bad request" }); }
  const a = body.action;

  try {
    let out;
    if (a === "state") {
      const [{ market }, images] = await Promise.all([M.readMarket(), imagesOrEmpty()]);
      return res.status(200).json({ ok: true, state: { ...M.adminSnapshot(market, images), appId: await appId() } });
    }
    const images = await imagesOrEmpty();
    switch (a) {
      case "coins":         out = await change(images, "coins", (m) => M.adminCoins(m, body.userId, body.mode, body.amount)); break;
      case "slots":         out = await change(images, "slots", (m) => M.adminSlots(m, body.userId, body.extra)); break;
      case "giveCat":       out = await change(images, "give a cat", (m) => {
                              if (body.file && !images.includes(body.file)) return { noSave: true, ok: false, message: "That photo isn't in the repo." };
                              return M.adminGiveCat(m, body.userId, { num: body.num, file: body.file });
                            }); break;
      case "giftCats":      out = await change(images, "gift cats", (m) => M.adminGiftCats(m, images, body.userId, body.tiers, body.why, body.ultraCode)); break;
      case "schedulePost":  out = await change(images, "schedule a post", (m) => M.adminSchedulePost(m, body.text, body.at)); break;
      case "planParty": {
        if (!body.save) {   // just the preview: nothing is saved
          const { market } = await M.readMarket();
          out = M.adminPlanParty(market, body.party || {}, false, body.ultraCode);
          if (out.ok) return res.status(200).json({ ok: true, message: out.message, preview: out.preview });
          break;
        }
        out = await change(images, "schedule a party", (m) => M.adminPlanParty(m, body.party || {}, true, body.ultraCode));
        break;
      }
      case "cancelScheduled": out = await change(images, "cancel a scheduled thing", (m) => M.adminCancelScheduled(m, body.id)); break;
      case "seasonRewards": out = await change(images, "season rewards", (m) => M.adminSeasonRewards(m, body.rewards || {})); break;
      case "undoGift":      out = await change(images, "undo a gift", (m) => M.adminUndoGift(m, body.id)); break;
      case "takeCat":       out = await change(images, "take a cat", (m) => M.adminTakeCat(m, body.num)); break;
      case "settings":      out = await change(images, "settings", (m) => M.adminSetSettings(m, body.values)); break;
      case "resetSettings": out = await change(images, "reset settings", (m) => M.adminResetSettings(m)); break;
      case "seasonEnd":     out = await change(images, "season end", (m) => M.adminSetSeasonEnd(m, body.endsAt)); break;
      case "pause":         out = await change(images, body.paused ? "pause market" : "resume market", (m) => M.adminSetPaused(m, body.paused === true)); break;
      case "resetPlayer":   out = await change(images, "reset a player", (m) => M.adminResetPlayer(m, body.userId)); break;
      case "spawn":
        out = await M.spawnCat({ file: body.file || undefined, tier: body.tier || undefined, value: body.value, ultraCode: body.ultraCode, troll: body.troll && typeof body.troll === "object" ? { tier: body.troll.tier, mode: body.troll.mode } : undefined });
        if (out.ok) { const { market } = await M.readMarket(); out.state = M.adminSnapshot(market, images); }
        break;
      case "announce":      out = await M.announce(body.text); break;
      case "unjail":        out = await change(images, "unjail a cat", (m) => M.adminUnjail(m, body.num)); break;
      case "protect":       out = await change(images, "protection", (m) => M.adminProtect(m, body.userId, body.hours)); break;
      case "board": {
        out = await M.refreshBoard();
        if (out.skipped) out = { ok: false, message: "Add LEADERBOARD_CHANNEL_ID in Vercel first (then redeploy)." };
        else { const { market } = await M.readMarket(); out.state = M.adminSnapshot(market, images); }
        break;
      }
      case "endSeason":
        out = await M.endSeason({ confirm: body.confirm, trophyName: body.trophyName, nextEndsAt: body.nextEndsAt, topN: body.topN ?? 3 });
        if (out.ok) { const { market } = await M.readMarket(); out.state = M.adminSnapshot(market, images); }
        break;
      case "addShopRole":
        out = await M.adminAddShopRole({ name: body.name, price: body.price, color: body.color, hoist: body.hoist });
        if (out.ok) { const { market } = await M.readMarket(); out.state = M.adminSnapshot(market, images); }
        break;
      case "ultraCode":     out = await change(images, "Ultra code", (m) => M.adminSetUltraCode(m, body.code, body.oldCode)); break;
      case "restore":
        out = await M.adminRestore({ ref: body.ref, confirm: body.confirm });
        if (out.ok) { const { market } = await M.readMarket(); out.state = M.adminSnapshot(market, images); }
        break;
      case "removeServer":
        out = await change(images, "remove a server", (m) => M.stopServer(m, String(body.guildId || ""), "the admin panel"));
        if (out.ok) await M.removeServerPings(String(body.guildId || ""), out.removed);
        break;
      case "registerCommands": {
        const r = await registerCommands();
        out = { ok: true, message: `Slash commands updated in Discord (${r.registered.length} commands). New ones can take a minute to show up; restarting Discord helps.` };
        break;
      }
      case "rolePanelOptions": {
        const r = await M.rolePanelOptions();
        if (!r.ok) return res.status(400).json({ ok: false, error: r.message });
        return res.status(200).json(r);
      }
      case "postRolePanel":
      case "deleteRolePanel":
        out = a === "postRolePanel" ? await M.adminPostRolePanel({ channelId: body.channelId, title: body.title, text: body.text, buttons: body.buttons }) : await M.adminDeleteRolePanel(String(body.messageId || ""));
        if (out.ok) { const { market } = await M.readMarket(); out.state = M.adminSnapshot(market, images); }
        break;
      case "shopRolePrice": out = await change(images, "role price", (m) => M.adminShopRolePrice(m, body.roleId, body.price)); break;
      case "removeShopRole": out = await change(images, "remove a shop role", (m) => M.adminRemoveShopRole(m, body.roleId)); break;
      case "guild": {
        const r = await M.guildTool(body.op, body.args || {});
        if (!r.ok) return res.status(400).json({ ok: false, error: r.message });
        return res.status(200).json(r);
      }
      default:              return res.status(400).json({ ok: false, error: `Unknown action "${a}"` });
    }
    if (!out.ok) return res.status(400).json({ ok: false, error: out.message });
    if (!["board", "announce"].includes(a)) await M.refreshBoardSafe();   // coins or cats may have moved
    return res.status(200).json({ ok: true, message: out.message, state: out.state });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, error: e.message });
  }
}
