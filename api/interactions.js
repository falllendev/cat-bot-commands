export const config = {
  api: {
    bodyParser: false,
  },
};

import { verifyKey } from "discord-interactions";
import { waitUntil } from "@vercel/functions";
import * as M from "../lib/market.js";

const PUBLIC_KEY = process.env.DISCORD_PUBLIC_KEY;
const EPHEMERAL = 64;          // only the person who ran the command sees the reply
const NO_PINGS = { parse: [] };

function getRawBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => { data += chunk; });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

// Discord wants an answer within 3 seconds, but talking to GitHub can take longer.
// So every command answers "thinking..." right away and finishes the real work in the
// background (waitUntil keeps Vercel running after the reply is sent).
export const _pending = new Set();
function background(promise) {
  const p = promise.catch((e) => console.error("background error:", e));
  _pending.add(p);
  p.finally(() => _pending.delete(p));
  try { waitUntil(p); } catch (e) { /* not running on Vercel (tests): the promise just runs */ }
}

function who(i) {
  const u = i.member?.user || i.user;
  return { id: u.id, name: M.displayName(u) };
}

function options(i) {
  return Object.fromEntries((i.data.options || []).map((o) => [o.name, o.value]));
}

const sorry = (user, text) => ({ content: `<@${user.id}> ❌ ${text}`, allowed_mentions: NO_PINGS });

// Turns a rules result into a Discord message
function reply(user, out, extra = {}) {
  if (!out.ok) return sorry(user, out.message);
  return { content: out.message, allowed_mentions: NO_PINGS, ...extra };
}

// =====================================================================
// Slash commands. Each returns the message body to show.
// =====================================================================
const COMMANDS = {
  async fatcat() {
    const images = await M.listImages();
    if (!images.length) return { content: "No cat photos found yet." };
    return { content: M.photoUrl(images[Math.floor(Math.random() * images.length)]) };
  },

  async mycats(i, user) {
    const { market: m } = await M.readMarket();
    const mine = M.ownedBy(m, user.id).sort((a, b) => m.photos[a].id - m.photos[b].id);
    const wallet = m.users[user.id] ? m.users[user.id].coins : M.SETTINGS.START_COINS;
    if (!mine.length) {
      return { content: `You don't own any cats yet. Watch the market channel and claim one!\n💰 **${M.coins(wallet)} coins**${m.users[user.id] ? "" : " (starting balance, yours when you play)"}. Try \`/daily\` too.` };
    }
    const lines = mine.map((f) => {
      const p = m.photos[f];
      const sale = m.forSale[f] ? ` · 🏷️ listed at ${M.coins(m.forSale[f].price)}` : "";
      return `${M.tierOf(p).emoji} **#${p.id}** ${M.tierOf(p).name} · ${M.coins(p.value)} coins${sale}`;
    });
    return {
      content: `**Your collection (${mine.length}/${M.SETTINGS.MAX_OWNED})**\n${lines.join("\n")}\n\n💰 **${M.coins(wallet)} coins** · 📈 Net worth **${M.coins(M.netWorth(m, user.id))}**`,
    };
  },

  async cat(i, user, o) {
    const { market: m } = await M.readMarket();
    const file = M.findByNumber(m, o.id);
    if (!file) return sorry(user, `There's no Cat #${o.id} yet.`);
    const p = m.photos[file];
    const owner = m.ownership[file];
    const lines = [
      `${M.tierOf(p).emoji} **Cat #${p.id}** (${M.tierOf(p).name}) · worth about **${M.coins(p.value)} coins**`,
      owner ? `Owner: <@${owner}>` : "Unclaimed",
    ];
    if (m.forSale[file]) lines.push(`🏷️ For sale: **${M.coins(m.forSale[file].price)} coins** (\`/buy cat:${p.id}\`)`);
    lines.push(M.photoUrl(file));
    return { content: lines.join("\n"), allowed_mentions: NO_PINGS };
  },

  async daily(i, user) {
    const out = await M.mutate((m) => M.daily(m, user), `Market: ${user.name} collects daily`);
    return { content: out.ok ? out.message : `❌ ${out.message}` };
  },

  async leaderboard() {
    const { market: m } = await M.readMarket();
    const top = M.leaderboard(m, 10);
    if (!top.length) return { content: "Nobody is playing yet. Claim a cat in the market channel!" };
    const medals = ["🥇", "🥈", "🥉"];
    const lines = top.map((t, n) => `${medals[n] || `${n + 1}.`} <@${t.uid}> · **${M.coins(t.worth)}** net worth · ${t.cats} cat${t.cats === 1 ? "" : "s"}`);
    return { content: `🏆 **Top collectors**\n${lines.join("\n")}`, allowed_mentions: NO_PINGS };
  },

  async sell(i, user, o) {
    const out = await M.mutate((m) => M.sell(m, user, o.cat, o.price), `Market: ${user.name} sells a cat`);
    return reply(user, out);
  },

  async unsell(i, user, o) {
    const out = await M.mutate((m) => M.unsell(m, user, o.cat), `Market: ${user.name} unlists a cat`);
    return reply(user, out);
  },

  async buy(i, user, o) {
    const out = await M.mutate((m) => M.buy(m, user, o.cat), `Market: ${user.name} buys a cat`);
    return reply(user, out);
  },

  async swap(i, user, o) {
    const out = await M.mutate((m) => M.proposeSwap(m, user, o.give, o.want), `Market: ${user.name} offers a swap`);
    if (!out.ok) return sorry(user, out.message);
    return {
      content: out.message,
      allowed_mentions: { users: [out.to] },
      components: [{
        type: 1,
        components: [
          { type: 2, style: 3, label: "Accept", emoji: { name: "✅" }, custom_id: `swap:accept:${out.swapId}` },
          { type: 2, style: 4, label: "Decline", emoji: { name: "✖️" }, custom_id: `swap:decline:${out.swapId}` },
        ],
      }],
    };
  },
};

// Only the person who ran these sees the answer
const PRIVATE_COMMANDS = new Set(["mycats", "daily"]);

async function runCommand(i, handler) {
  const user = who(i);
  let body;
  try {
    body = await handler(i, user, options(i));
  } catch (e) {
    console.error(e);
    body = { content: `Something went wrong: ${e.message}`, allowed_mentions: NO_PINGS };
  }
  await M.discord.editOriginal(i.application_id, i.token, body);
}

// =====================================================================
// Buttons (Claim, Accept, Decline)
// =====================================================================
// If something goes wrong after a button press, tell the person privately instead of staying silent.
async function tellPrivately(i, text) {
  try { await M.discord.followup(i.application_id, i.token, { content: text, flags: EPHEMERAL }); }
  catch (e) { console.error("could not send follow-up:", e); }
}

async function runClaim(i, user, file) {
  try {
    const out = await M.mutate((m) => M.claim(m, user, file), `Market: ${user.name} claims a cat`);
    if (out.ok) {
      await M.discord.editOriginal(i.application_id, i.token, {
        content: `${out.message}\n${M.photoUrl(file)}`,
        components: [],
        allowed_mentions: NO_PINGS,
      });
    } else {
      await tellPrivately(i, `❌ ${out.message}`);
    }
  } catch (e) {
    console.error(e);
    await tellPrivately(i, `❌ Something went wrong, press the button again. (${e.message})`);
  }
}

async function runSwapAnswer(i, user, swapId, accept) {
  try {
    const out = await M.mutate((m) => M.answerSwap(m, user, swapId, accept), `Market: swap ${accept ? "accepted" : "answered"}`);
    if (out.ok || out.gone) {
      await M.discord.editOriginal(i.application_id, i.token, { content: out.message, components: [], allowed_mentions: NO_PINGS });
    } else {
      await tellPrivately(i, `❌ ${out.message}`);
    }
  } catch (e) {
    console.error(e);
    await tellPrivately(i, `❌ Something went wrong, press the button again. (${e.message})`);
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).send("POST only");

  const signature = req.headers["x-signature-ed25519"];
  const timestamp = req.headers["x-signature-timestamp"];
  const rawBody = await getRawBody(req);

  let valid = false;
  try { valid = await verifyKey(rawBody, signature, timestamp, PUBLIC_KEY); } catch (e) { valid = false; }
  if (!valid) return res.status(401).send("Bad request signature");

  const interaction = JSON.parse(rawBody);

  // 1 = Discord checking that the endpoint works
  if (interaction.type === 1) return res.json({ type: 1 });

  // 2 = slash command
  if (interaction.type === 2) {
    const name = interaction.data.name;
    const run = COMMANDS[name];
    if (!run) return res.json({ type: 4, data: { content: "I don't know that command yet.", flags: EPHEMERAL } });
    background(runCommand(interaction, run));
    return res.json({ type: 5, data: PRIVATE_COMMANDS.has(name) ? { flags: EPHEMERAL } : {} });
  }

  // 3 = button click
  if (interaction.type === 3) {
    const id = interaction.data.custom_id || "";
    const user = who(interaction);
    if (id.startsWith("claim:")) {
      background(runClaim(interaction, user, id.slice("claim:".length)));
      return res.json({ type: 6 });
    }
    if (id.startsWith("swap:")) {
      const [, action, swapId] = id.split(":");
      background(runSwapAnswer(interaction, user, swapId, action === "accept"));
      return res.json({ type: 6 });
    }
    return res.json({ type: 4, data: { content: "That button doesn't do anything anymore.", flags: EPHEMERAL } });
  }

  return res.status(400).send("Unknown interaction type");
}
