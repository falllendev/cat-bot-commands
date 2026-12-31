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
  // after anything a brand-new player did, hand them their starter cat straight away
  const p = promise.then(async () => { if (M.takeNewPlayerFlag()) await M.deliverStartersSafe(); }).catch((e) => console.error("background error:", e));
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

// The /slots screen: how full you are, and a button to buy room (the price is in the button
// so a price change between looking and clicking is caught instead of charging the wrong amount)
function slotsView(m, uid) {
  const S = M.cfg(m);
  const used = M.ownedBy(m, uid).length;
  const cap = M.slotCap(m, uid);
  const bought = m.users[uid]?.extraSlots || 0;
  const wallet = m.users[uid] ? m.users[uid].coins : S.START_COINS;
  const cost = M.nextSlotCost(m, uid);
  const body = {
    content: `🐾 **Cat slots: ${used}/${cap}** (${S.MAX_OWNED} base${bought ? ` + ${bought} bought` : ""})\n💰 You have **${M.coins(wallet)} coins**.\n` +
      (cost === null ? "You've unlocked every extra slot!" : `The next slot costs **${M.coins(cost)} coins**.`),
    allowed_mentions: NO_PINGS,
    components: [],
  };
  if (cost !== null) {
    body.components = [{ type: 1, components: [{ type: 2, style: 3, label: `Buy a slot (${M.coins(cost)} coins)`, emoji: { name: "➕" }, custom_id: `slot:buy:${cost}` }] }];
  }
  return body;
}

// /mycats: a summary, then the cats as picture cards, a few per page with ◀ ▶ buttons
const MYCATS_PAGE = 5;
const TIER_COLOR = { Common: 0x9e9e9e, Uncommon: 0x2ecc71, Rare: 0x3498db, Legendary: 0x9b59b6, Golden: 0xf5b700, Ultra: 0xff4fd8, Godly: 0xe11d48 };
function mycatsView(m, uid, page, viewer = uid) {
  const S = M.cfg(m);
  const own = viewer === uid;
  const whose = own ? "Your" : `<@${uid}>'s`;
  const mine = M.ownedBy(m, uid).filter((f) => m.photos[f]).sort((a, b) => m.photos[a].id - m.photos[b].id);
  const wallet = m.users[uid] ? m.users[uid].coins : S.START_COINS;
  const guard = M.protectedLeft(m, uid);
  const guardLine = guard ? `\n🛡️ Protected from thieves for **${M.waitText(guard)}**` : "";
  if (!mine.length && !own) return { content: `<@${uid}> doesn't own any cats yet.`, embeds: [], components: [], allowed_mentions: NO_PINGS };
  if (!mine.length) {
    return { content: `You don't own any cats yet. Watch the market channel and claim one!\n💰 **${M.coins(wallet)} coins**${m.users[uid] ? "" : " (starting balance, yours when you play)"}. Try \`/daily\` too.${guardLine}${m.users[uid]?.streak ? `\n🔥 ${m.users[uid].streak}-day /daily streak` : ""}`, embeds: [], components: [], allowed_mentions: NO_PINGS };
  }
  const cap = M.slotCap(m, uid);
  const pages = Math.ceil(mine.length / MYCATS_PAGE);
  page = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const embeds = mine.slice(page * MYCATS_PAGE, (page + 1) * MYCATS_PAGE).map((f) => {
    const p = m.photos[f];
    const t = M.tierOf(p);
    const jail = M.jailLeft(m, f);
    const bits = [`💰 Worth \`${M.coins(p.value)}\``, jail ? `🔒 In cat jail (${M.waitText(jail)} left)` : `⏱️ Earns \`+${M.coins(M.incomeOf(m, f))}\`/h`];
    if (p.beds) bits.push(`🛏️ x${p.beds}`);
    const treat = M.treatLeft(m, f);
    if (treat > 0) bits.push(`🐟 treat ${M.waitText(treat)}`);
    if (m.forSale[f]) bits.push(`🏷️ Listed for \`${M.coins(m.forSale[f].price)}\``);
    return { title: `${t.emoji} Cat #${p.id} · ${t.name}${p.edition > 1 ? ` · Edition ${p.edition}` : ""}${p.holiday ? ` · 🎄 Holiday ${p.holiday}` : ""}${p.newYear ? ` · 🎆 New Year ${p.newYear}` : ""}`, description: bits.join(" · "), color: TIER_COLOR[t.name] ?? 0x9e9e9e, image: { url: M.photoUrl(f) } };
  });
  const body = {
    content: `**${whose} collection (${mine.length}/${cap})**${M.prestigeTag(m, uid) ? ` · ${M.prestigeTag(m, uid)}` : ""}${pages > 1 ? ` · page ${page + 1}/${pages}` : ""}\n` +
      `💰 **${M.coins(wallet)} coins** · 📈 Net worth **${M.coins(M.netWorth(m, uid))}**\n` +
      `⏱️ ${own ? "Your" : "Their"} cats earn **+${M.coins(M.incomePerHour(m, uid))} coins every hour**, paid every minute` +
      (m.users[uid]?.earned ? `\n💸 They've paid ${own ? "you" : "them"} **${M.coins(m.users[uid].earned)} coins** so far` : "") + guardLine +
      (m.hall?.[uid]?.trophies?.length ? `\n🏆 ${m.hall[uid].trophies.map((t) => `Season ${t.season} ${["🥇", "🥈", "🥉"][t.place - 1] || "#" + t.place}`).join(" · ")}` : "") +
      (m.users[uid]?.streak ? `\n🔥 ${m.users[uid].streak}-day /daily streak` : "") +
      (Object.keys(m.users[uid]?.badges || {}).length ? `\n🏅 ${M.BADGES.filter((b) => m.users[uid].badges[b.id]).map((b) => b.emoji).join("")} (${Object.keys(m.users[uid].badges).length}/${M.BADGES.length}, see \`/badges\`)` : "") +
      (own && mine.length >= cap ? "\n🐾 You're full! `/slots` buys more room." : ""),
    embeds,
    components: [],
    allowed_mentions: NO_PINGS,
  };
  if (pages > 1) {
    body.components = [{ type: 1, components: [
      { type: 2, style: 2, emoji: { name: "◀️" }, custom_id: `mycats:${uid}:${page - 1}${own ? "" : ":" + viewer}`, disabled: page === 0 },
      { type: 2, style: 2, label: `${page + 1} / ${pages}`, custom_id: "mycats:page", disabled: true },
      { type: 2, style: 2, emoji: { name: "▶️" }, custom_id: `mycats:${uid}:${page + 1}${own ? "" : ":" + viewer}`, disabled: page >= pages - 1 },
    ] }];
  }
  return body;
}

// After any successful action, hand out badges the player has just earned (saved in the same write)
const earn = (uid, fn) => (m) => {
  const r = fn(m);
  if (r && r.ok && !r.noSave) { r.badges = M.checkBadges(m, uid); r.quests = M.checkQuests(m, uid); }
  return r;
};
const badgeText = (list, quests) => (list && list.length ? "\n" + list.map((b) => `🏅 **New badge: ${b.emoji} ${b.name}!** ${b.desc} (+${M.coins(b.reward)} coins)`).join("\n") : "") +
  (quests && quests.length ? "\n" + quests.map((q) => `📜 **Quest done: ${q.text}** +${M.coins(q.reward)} coins`).join("\n") : "");

// Turns a rules result into a Discord message
function reply(user, out, extra = {}) {
  if (!out.ok) return sorry(user, out.message);
  return { content: out.message + badgeText(out.badges, out.quests), allowed_mentions: NO_PINGS, _changed: true, ...extra };
}

// The /protect screen: your protection and a button to buy more (price in the button, like /slots)
function protectView(m, uid) {
  const S = M.cfg(m);
  const left = M.protectedLeft(m, uid);
  const wallet = m.users[uid] ? m.users[uid].coins : S.START_COINS;
  const maxH = Math.max(S.PROTECT_MAX_HOURS, S.PROTECT_HOURS);
  const canStack = left + S.PROTECT_HOURS * 3600e3 <= maxH * 3600e3;
  const body = {
    content: `🛡️ **Protection** keeps thieves away from your cats.\n` +
      (left ? `You're protected for another **${M.waitText(left)}**.` : "You're **not protected** right now.") +
      `\n💰 You have **${M.coins(wallet)} coins**. ${S.PROTECT_HOURS}h of protection costs **${M.coins(S.PROTECT_COST)} coins** (stacks up to ${maxH}h).` +
      (S.STEAL_SHIELD_DAMAGE_HOURS > 0 ? `\n⚠️ Every robbery attempt on you knocks **${S.STEAL_SHIELD_DAMAGE_HOURS}h** off your protection.` : "") +
      `\n_While you're protected you can't steal either._`,
    allowed_mentions: NO_PINGS,
    components: [],
  };
  if (canStack) {
    body.components = [{ type: 1, components: [{ type: 2, style: 1, label: `Buy ${S.PROTECT_HOURS}h (${M.coins(S.PROTECT_COST)} coins)`, emoji: { name: "🛡️" }, custom_id: `protect:buy:${S.PROTECT_COST}:${M.protectStamp(m, uid)}` }] }];
  }
  return body;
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

  async mycats(i, user, o) {
    const { market: m } = await M.readMarket();
    return mycatsView(m, o.player || user.id, 0, user.id);
  },

  async fuse(i, user, o) {
    const { market: m } = await M.readMarket();
    const plan = M.fusePlan(m, user.id, o.tier);
    if (!plan.ok) return { content: `❌ ${plan.message}\n\n${fuseHelp(m)}` };
    const to = plan.step.to;
    const ids = plan.cats.map((f) => m.photos[f].id);
    const bedTag = (f) => (m.photos[f].beds > 0 ? ` · 🛏️ ${m.photos[f].beds} bed${m.photos[f].beds === 1 ? "" : "s"}` : "");
    const warn = plan.bedded.length
      ? `\n\n⚠️ **Heads up: ${plan.bedded.length === 1 ? "this cat has" : "these cats have"} cozy beds:** ${plan.bedded.map((f) => `Cat #${m.photos[f].id}`).join(", ")}. ` +
        `Fusing removes **${plan.bedsLost} bed${plan.bedsLost === 1 ? "" : "s"}** and gives you **half back: ${M.coins(plan.refund)} coins**. If you'd rather keep them, just don't press the button.`
      : "";
    return {
      content: `🔀 **Fuse ${plan.cats.length} ${o.tier} cats into 1 ${to}?**\n` +
        plan.cats.map((f) => `${M.label(m, f)} · worth ${M.coins(m.photos[f].value)}${bedTag(f)}`).join("\n") +
        `\n\nCat #${m.photos[plan.keep].id} becomes ${M.aOrAn(to)} **${to}** with a fresh value${m.photos[plan.keep].beds > 0 ? " and **keeps its beds**" : ""}, and the other ${plan.cats.length - 1} are **used up for good**, freeing **${plan.cats.length - 1} slot${plan.cats.length === 2 ? "" : "s"}**. (Cats without beds are picked first, cheapest first; cats in jail or up for sale are left out.)` + warn,
      components: [{ type: 1, components: [{ type: 2, style: plan.bedded.length ? 4 : 3, label: plan.bedded.length ? `Fuse anyway (+${M.coins(plan.refund)} back)` : `Fuse into ${M.aOrAn(to)} ${to}`, emoji: { name: "🔀" }, custom_id: `fuse:${o.tier}:${ids.join(",")}` }] }],
      allowed_mentions: NO_PINGS,
    };
  },

  async roles(i, user) {
    const { market: m } = await M.readMarket();
    return M.rolesView(m, user.id, i.member?.roles || []);
  },

  async cat(i, user, o) {
    const { market: m } = await M.readMarket();
    const file = M.findByNumber(m, o.id);
    if (!file) return sorry(user, `There's no Cat #${o.id} yet.`);
    const p = m.photos[file];
    const owner = m.ownership[file];
    const troll = M.trollOf(m, file);
    if (troll) {   // 😈 keep the act up: show what the troll drop pretends to be
      const t = M.tierByName(troll.fake.tier);
      return { content: `${t.emoji} **Cat #${p.id}** (${t.name}) · worth about **${M.coins(troll.fake.value)} coins**\nUnclaimed\n⏱️ Earns its owner **+${M.coins(troll.fake.value * M.cfg(m).DIVIDEND_RATE * (M.cfg(m).TIER_INCOME[t.name] ?? 1))} coins/hour** (paid every minute)\n${M.photoUrl(file)}`, allowed_mentions: NO_PINGS };
    }
    if (M.isMystery(m, file)) return { content: `❓ **Cat #${p.id}** is the current mystery cat. Nobody knows its rarity yet, not even the bot: it's rolled the moment someone claims it!\n${M.photoUrl(file)}`, allowed_mentions: NO_PINGS };
    const lines = [
      `${M.tierOf(p).emoji} **Cat #${p.id}** (${M.tierOf(p).name}) · worth about **${M.coins(p.value)} coins**`,
      owner ? `Owner: <@${owner}>` : "Unclaimed",
    ];
    if (p.edition > 1) { const orig = m.photos[M.baseFile(file)]; lines.push(`📄 Edition ${p.edition} of this photo${orig ? ` (the original is Cat #${orig.id})` : ""}`); }
    if (p.holiday) lines.push(`🎄 Holiday cat from the ${p.holiday} December event`);
    if (p.newYear) lines.push(`🎆 New Year cat from the ${p.newYear} drop party`);
    const jail = M.jailLeft(m, file);
    if (jail) lines.push(`🔒 In cat jail for another **${M.waitText(jail)}** (no income until it's out)`);
    else lines.push(`⏱️ Earns its owner **+${M.coins(M.incomeOf(m, file))} coins/hour** (paid every minute)`);
    if (m.forSale[file]) lines.push(`🏷️ For sale: **${M.coins(m.forSale[file].price)} coins** (\`/buy cat:${p.id}\`)`);
    lines.push(M.photoUrl(file));
    return { content: lines.join("\n"), allowed_mentions: NO_PINGS };
  },

  // 🌐 /setup: hourly cat photos in another server (Manage Server or Administrator only)
  async setup(i, user, o) {
    if (!i.guild_id) return { content: "Use `/setup` inside a server." };
    if (process.env.GUILD_ID && i.guild_id === process.env.GUILD_ID) return { content: "This is the cat market's home server, so the hourly cat photo already posts here. 🐱 `/setup` is for other servers." };
    let perms = 0n;
    try { perms = BigInt(i.member?.permissions || 0); } catch (e) { perms = 0n; }
    if (!(perms & 0x20n) && !(perms & 0x8n)) return { content: "❌ Only people who can **Manage Server** can use `/setup`." };
    if (o.turn_off) {
      const out = await M.mutate((m) => M.stopServer(m, i.guild_id, user.name), `Market: ${user.name} turns off hourly photos`);
      if (out.ok) await M.removeServerPings(i.guild_id, out.removed);
      return { content: out.ok ? out.message : `❌ ${out.message}` };
    }
    if (!o.channel) {
      const { market } = await M.readMarket();
      const s = market.servers?.[i.guild_id];
      if (s) return { content: `🐱 Hourly cat photos are posted in <#${s.channelId}>. Use \`/setup channel:\` to move them or \`/setup turn_off:True\` to stop.` };
    }
    // say up front what's missing, with a link that fixes it
    const pings = o.pings !== false;
    const missing = M.missingSetupPerms(await M.botGuildPerms(i.guild_id), { makeChannel: !o.channel, pings });
    if (missing?.some((p) => p !== "Manage Roles" || !o.channel)) {
      return { content: `❌ I'm missing some permissions here: **${missing.join("**, **")}**.\nRe-add me with this link to fix it (it keeps everything, it just updates my permissions): ${M.inviteLink(i.application_id)}\nThen run \`/setup\` again.` };
    }
    let guildName = null;
    try { guildName = (await M.discord.get(`/guilds/${i.guild_id}`))?.name || null; } catch (e) { /* just shows the id in the admin panel */ }
    const out = await M.setupServer({ guildId: i.guild_id, guildName, channelId: o.channel || null, user, pings, parentId: i.channel?.parent_id || null, appId: i.application_id });
    return { content: out.ok ? out.message : `❌ ${out.message}` };
  },

  async bank(i, user) {
    const { market: m } = await M.readMarket();
    return M.bankView(m, user.id);
  },

  async slots(i, user) {
    const { market: m } = await M.readMarket();
    return slotsView(m, user.id);
  },

  async daily(i, user) {
    const out = await M.mutate(earn(user.id, (m) => M.daily(m, user)), `Market: ${user.name} collects daily`);
    return { content: out.ok ? out.message + badgeText(out.badges, out.quests) : `❌ ${out.message}`, _changed: out.ok };
  },

  async pet(i, user, o) {
    const out = await M.mutate(earn(user.id, (m) => M.pet(m, user, o.cat)), `Market: ${user.name} pets a cat`);
    return { content: out.ok ? out.message + badgeText(out.badges, out.quests) : `❌ ${out.message}`, _changed: out.ok };
  },

  async shop(i, user, o) {
    if (!o.item) {
      const { market: m } = await M.readMarket();
      return { content: M.shopView(m, user.id), allowed_mentions: NO_PINGS };
    }
    const out = await M.mutate(earn(user.id, (m) => M.buyItem(m, user, o.item, o.cat)), `Market: ${user.name} shops`);
    return { content: out.ok ? out.message + badgeText(out.badges, out.quests) : `❌ ${out.message}`, _changed: out.ok, allowed_mentions: NO_PINGS };
  },

  async badges(i, user) {
    const { market: m } = await M.readMarket();
    return { content: M.badgesView(m, user.id), allowed_mentions: NO_PINGS };
  },

  async protect(i, user) {
    const { market: m } = await M.readMarket();
    return protectView(m, user.id);
  },

  async steal(i, user, o) {
    const target = i.data.resolved?.users?.[o.player];
    if (target?.bot) return { content: "❌ Bots don't own cats. Pick a player." };
    const out = await M.mutate(earn(user.id, (m) => M.steal(m, user, o.player, undefined, o.cat)), `Market: ${user.name} attempts a heist`);
    if (!out.ok) return { content: `❌ ${out.message}` };
    if (out.publicMessage) await M.postToMarket(out.publicMessage, out.pings);
    return { content: out.message + badgeText(out.badges, out.quests), _changed: true };
  },

  async sell(i, user, o) {
    const out = await M.mutate(earn(user.id, (m) => M.sell(m, user, o.cat, o.price)), `Market: ${user.name} sells a cat`);
    return reply(user, out);
  },

  async unsell(i, user, o) {
    const out = await M.mutate((m) => M.unsell(m, user, o.cat), `Market: ${user.name} unlists a cat`);
    return reply(user, out);
  },

  // /buy shows the price with a button first, so a seller can't raise it between looking and buying
  async buy(i, user, o) {
    const { market: m } = await M.readMarket();
    const out = M.buyConfirm(m, user, o.cat);
    if (!out.ok) return sorry(user, out.message);
    return out.body;
  },

  // (no longer in the command list, /trade replaced it; kept so an old cached /swap still works)
  async swap(i, user, o) {
    const out = await M.mutate((m) => M.proposeSwap(m, user, o.give, o.want), `Market: ${user.name} offers a swap`);
    if (!out.ok) return sorry(user, out.message);
    return offerBody(out);
  },

  async invite(i, user) {
    const out = await M.myInvite(user);
    if (!out.ok) return sorry(user, out.message);
    return { content: out.message };
  },

  async trade(i, user, o) {
    const target = o.player ? i.data.resolved?.users?.[o.player] : null;
    if (target?.bot) return sorry(user, "Bots don't trade cats. Pick a player.");
    if (isTradeBuilder(i)) {   // just a player: open the private picker
      if (!o.player) return sorry(user, "Pick who to trade with: `/trade player:@someone`. Or put cat numbers in `give` / `want`.");
      let view;
      const out = await M.mutate((m) => { const r = M.startTradeDraft(m, user, o.player); if (r.ok) view = M.tradeDraftView(m, r.draftId); return r; }, `Market: ${user.name} starts a trade`);
      if (!out.ok) return sorry(user, out.message);
      return view;
    }
    const out = await M.mutate((m) => M.proposeTrade(m, user, { to: o.player, give: o.give, want: o.want, coins: o.coins, ask: o.ask }), `Market: ${user.name} offers a trade`);
    if (!out.ok) return sorry(user, out.message);
    return offerBody(out);
  },

  async trades(i, user) {
    const { market: m } = await M.readMarket();
    const list = M.myTrades(m, user.id);
    if (!list.length) return { content: "📭 You have no open trade offers. Start one with `/trade player:@someone`.", allowed_mentions: NO_PINGS };
    const shown = list.slice(0, 5);
    return {
      content: `🤝 **Your open trades**\n` + shown.map((t, k) => `${k + 1}. ${t.sent ? `📤 To <@${t.other}>` : `📥 From <@${t.other}>`}: ${t.text}`).join("\n") +
        (list.length > 5 ? `\n_…and ${list.length - 5} more._` : ""),
      allowed_mentions: NO_PINGS,
      components: shown.map((t, k) => ({ type: 1, components: t.sent
        ? [{ type: 2, style: 4, label: `Cancel #${k + 1}`, custom_id: `swap:decline:${t.id}` }]
        : [{ type: 2, style: 3, label: `Accept #${k + 1}`, custom_id: `swap:accept:${t.id}` }, { type: 2, style: 2, label: `Decline #${k + 1}`, custom_id: `swap:decline:${t.id}` }] })),
    };
  },

  async quests(i, user) {
    const out = await M.mutate((m) => M.questsView(m, user), `Market: ${user.name} checks quests`);
    return { content: out.message, allowed_mentions: NO_PINGS, _changed: !out.noSave };
  },

  async collections(i, user) {
    const { market: m } = await M.readMarket();
    return { content: M.collectionsView(m, user).message, allowed_mentions: NO_PINGS };
  },
};

// The offer message with Accept / Decline buttons (the person who offered can press Decline to cancel)
function offerBody(out) {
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
}

// Only the person who ran these sees the answer
const PRIVATE_COMMANDS = new Set(["mycats", "daily", "slots", "pet", "steal", "protect", "shop", "badges", "invite", "roles", "fuse", "bank", "setup", "trades", "quests", "collections"]);
// /trade with only a player (no cat numbers or coins) opens the private picker instead of posting an offer
const isTradeBuilder = (i) => i.data.name === "trade" && !(i.data.options || []).some((o) => ["give", "want", "coins", "ask"].includes(o.name));
const isPrivate = (i) => PRIVATE_COMMANDS.has(i.data.name) || isTradeBuilder(i);

// Commands that work in every server; the rest only in the home server (GUILD_ID)
const OPEN_EVERYWHERE = new Set(["fatcat", "setup"]);
const away = (name) => async () => M.awayBody(name, await M.homeInvite());

async function runCommand(i, handler) {
  const user = who(i);
  let body;
  try {
    body = await handler(i, user, options(i));
  } catch (e) {
    console.error(e);
    body = { content: `Something went wrong: ${e.message}`, allowed_mentions: NO_PINGS };
  }
  const { _changed: changed, _more: more = [], ...first } = body;
  await M.discord.editOriginal(i.application_id, i.token, first);
  const priv = isPrivate(i);
  for (const extra of more) await M.discord.followup(i.application_id, i.token, { ...extra, allowed_mentions: NO_PINGS, ...(priv ? { flags: EPHEMERAL } : {}) });
  if (changed) await M.refreshBoardSafe();   // someone's coins or cats changed: update the leaderboard channel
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
    const out = await M.mutate(earn(user.id, (m) => M.claim(m, user, file)), `Market: ${user.name} claims a cat`);
    if (out.ok) {
      await M.discord.editOriginal(i.application_id, i.token, {
        content: out.noPhoto ? out.message : `${out.message}\n${M.photoUrl(file)}`,
        components: [],
        allowed_mentions: NO_PINGS,
      });
      if (out.badges?.length || out.quests?.length) await tellPrivately(i, badgeText(out.badges, out.quests).trim());
      await M.refreshBoardSafe();
    } else {
      // a leftover Claim button: fix the message so nobody else gets fooled by it
      if (out.post) { try { await M.discord.editOriginal(i.application_id, i.token, out.post); } catch (e) { console.error("could not fix an old listing:", e); } }
      await tellPrivately(i, `❌ ${out.message}`);
    }
  } catch (e) {
    console.error(e);
    await tellPrivately(i, `❌ Something went wrong, press the button again. (${e.message})`);
  }
}

// The Buy button under /buy: buys only at the price the button shows
async function runBuy(i, user, num, price) {
  try {
    const out = await M.mutate(earn(user.id, (m) => M.buy(m, user, num, price)), `Market: ${user.name} buys a cat`);
    if (out.ok) {
      await M.discord.editOriginal(i.application_id, i.token, { content: out.message + badgeText(out.badges), components: [], allowed_mentions: NO_PINGS });
      await M.refreshBoardSafe();
    } else {
      await tellPrivately(i, `❌ ${out.message}`);
    }
  } catch (e) {
    console.error(e);
    await tellPrivately(i, `❌ Something went wrong, press the button again. (${e.message})`);
  }
}

async function runSlotBuy(i, user, expectedCost) {
  try {
    const out = await M.mutate((m) => {
      const r = M.buySlot(m, user, expectedCost);
      if (r.ok) { r.badges = M.checkBadges(m, user.id); r.view = slotsView(m, user.id); }
      return r;
    }, `Market: ${user.name} buys a cat slot`);
    if (out.ok) {
      await M.discord.editOriginal(i.application_id, i.token, { ...out.view, content: `${out.message}${badgeText(out.badges, out.quests)}\n\n${out.view.content}` });
      await M.refreshBoardSafe();
    } else {
      await tellPrivately(i, `❌ ${out.message}`);
    }
  } catch (e) {
    console.error(e);
    await tellPrivately(i, `❌ Something went wrong, press the button again. (${e.message})`);
  }
}

async function runProtectBuy(i, user, expectedCost, stamp) {
  try {
    const out = await M.mutate((m) => {
      const r = M.buyProtection(m, user, expectedCost, undefined, stamp);
      if (r.ok) { r.badges = M.checkBadges(m, user.id); r.view = protectView(m, user.id); }
      return r;
    }, `Market: ${user.name} buys protection`);
    if (out.ok) {
      await M.discord.editOriginal(i.application_id, i.token, { ...out.view, content: `${out.message}${badgeText(out.badges, out.quests)}\n\n${out.view.content}` });
      await M.refreshBoardSafe();
    } else {
      await tellPrivately(i, `❌ ${out.message}`);
    }
  } catch (e) {
    console.error(e);
    await tellPrivately(i, `❌ Something went wrong, press the button again. (${e.message})`);
  }
}

// "Show top 20" under the leaderboard: a private answer for whoever pressed it
async function runBoardWide(i, user) {
  let body;
  try {
    const { market } = await M.readMarket();
    body = M.boardWideBody(market, user.id);
  } catch (e) {
    console.error(e);
    body = { content: `❌ Something went wrong, press the button again. (${e.message})`, allowed_mentions: NO_PINGS };
  }
  await M.discord.editOriginal(i.application_id, i.token, body);
}

async function runMycatsPage(i, owner, page) {
  const user = who(i);
  let body;
  try {
    const { market } = await M.readMarket();
    body = mycatsView(market, owner, page, user.id);
  } catch (e) {
    console.error(e);
    return tellPrivately(i, `❌ Something went wrong, press the button again. (${e.message})`);
  }
  await M.discord.editOriginal(i.application_id, i.token, body);
}

// What /fuse can do, with the current numbers from the admin panel
function fuseHelp(m) {
  const S = M.cfg(m);
  const rows = [["Common", "Uncommon", S.FUSE_COMMON], ["Uncommon", "Rare", S.FUSE_UNCOMMON], ["Rare", "Legendary", S.FUSE_RARE], ["Legendary", "Golden", S.FUSE_LEGENDARY], ["Golden", "Ultra", S.FUSE_GOLDEN], ["Ultra", "Godly", S.FUSE_ULTRA]];
  return "**Recipes:** " + rows.filter((r) => r[2] > 0).map(([a, b, n]) => `${n} ${a} → 1 ${b}${b === "Godly" ? ` (👑 ${M.godlyLeft(m)} of ${S.GODLY_MAX_CRAFTS} left)` : ""}`).join(" · ");
}

// 🔀 The Fuse button under /fuse: do it, show the result privately and to the market
async function runFuse(i, user, tier, ids) {
  try {
    const out = await M.mutate(earn(user.id, (m) => M.fuse(m, user, tier, ids)), `Market: ${user.name} fuses cats`);
    if (!out.ok) return tellPrivately(i, `❌ ${out.message}`);
    await M.discord.editOriginal(i.application_id, i.token, { content: `${out.message}\nYou freed **${out.freed} slot${out.freed === 1 ? "" : "s"}**.${badgeText(out.badges, out.quests)}\n${M.photoUrl(out.keep)}`, components: [], allowed_mentions: NO_PINGS });
    if (out.announce) await M.postToMarket(out.publicMessage || out.message);   // Ultras by default; others per FUSE_ANNOUNCE
    await M.refreshBoardSafe();
  } catch (e) {
    console.error(e);
    await tellPrivately(i, `❌ Something went wrong, run \`/fuse\` again. (${e.message})`);
  }
}

// 👑 Buy button under /roles: pay, get the role in Discord (refunded if Discord says no), show it off
async function runRoleBuy(i, user, roleId) {
  try {
    const have = i.member?.roles || [];
    const out = await M.mutate(earn(user.id, (m) => M.buyRole(m, user, roleId, have)), `Market: ${user.name} buys a role`);
    if (!out.ok) return tellPrivately(i, `❌ ${out.message}`);
    const given = await M.giveShopRole(user, out);
    if (!given) return tellPrivately(i, "❌ Discord wouldn't give you that role, so your coins were refunded. Tell an admin!");
    const { market } = await M.readMarket();
    await M.discord.editOriginal(i.application_id, i.token, M.rolesView(market, user.id, [...have, roleId]));
    await tellPrivately(i, `✅ You now have the **${out.role.name}** role!${badgeText(out.badges, out.quests)}`);
    if (M.cfg(market).ROLE_ANNOUNCE === 1) await M.postToMarket(out.message);   // off by default: it flooded the channel
    await M.refreshBoardSafe();
  } catch (e) {
    console.error(e);
    await tellPrivately(i, `❌ Something went wrong, press the button again. (${e.message})`);
  }
}

// 🏦 The /bank screen's buttons and menu: everything happens on that one private message
async function runBank(i, user, id) {
  try {
    const [, action, arg, arg2] = id.split(":");
    let body;
    if (action === "back" || action === "sell" || action === "pick") {
      const { market } = await M.readMarket();
      body = action === "back" ? M.bankView(market, user.id) : action === "sell" ? M.bankSellMenu(market, user.id) : M.bankConfirm(market, user.id, Number(i.data.values?.[0]));
    } else if (action === "sellok") {
      const out = await M.mutate(earn(user.id, (m) => M.sell(m, user, Number(arg))), `Market: ${user.name} sells a cat to the bank`);
      if (!out.ok) return tellPrivately(i, `❌ ${out.message}`);
      const { market } = await M.readMarket();
      const v = M.bankView(market, user.id);
      body = { ...v, content: `${out.message}${badgeText(out.badges, out.quests)}\n\n${v.content}` };
      await M.refreshBoardSafe();
    } else if (action === "buy") {
      const out = await M.mutate(earn(user.id, (m) => M.buyRandom(m, user, Number(arg), undefined, Number(arg2))), `Market: ${user.name} buys a random cat`);
      if (!out.ok) return tellPrivately(i, `❌ ${out.message}`);
      const { market } = await M.readMarket();
      const v = M.bankView(market, user.id);
      body = { ...v, content: `${out.message}${badgeText(out.badges, out.quests)}\n${M.photoUrl(out.file)}\n\n${v.content}` };
      await M.refreshBoardSafe();
    } else return tellPrivately(i, "That button doesn't do anything anymore.");
    await M.discord.editOriginal(i.application_id, i.token, body);
  } catch (e) {
    console.error(e);
    await tellPrivately(i, `❌ Something went wrong, open \`/bank\` again. (${e.message})`);
  }
}

// 🎭 A role button: give or take the role, answer privately
async function runRoleToggle(i, user, roleId) {
  let out;
  try { out = await M.toggleRole(i.guild_id, user, roleId, i.member?.roles || []); }
  catch (e) { console.error(e); out = { ok: false, message: "Something went wrong, try again in a moment." }; }
  await M.discord.editOriginal(i.application_id, i.token, { content: out.ok ? out.message : `❌ ${out.message}`, allowed_mentions: NO_PINGS });
}

// 🧩 The trade builder's menus and buttons
async function runTradeBuilder(i, user, action, draft, values) {
  try {
    if (action === "cancel") {
      await M.mutate((m) => M.cancelTradeDraft(m, user, draft), `Market: ${user.name} cancels a trade screen`);
      return await M.discord.editOriginal(i.application_id, i.token, { content: "Trade cancelled. Nothing was sent.", components: [] });
    }
    if (action === "send") {
      const out = await M.mutate((m) => M.sendTradeDraft(m, user, draft), `Market: ${user.name} offers a trade`);
      if (!out.ok) {
        if (out.gone) return await M.discord.editOriginal(i.application_id, i.token, { content: `❌ ${out.message}`, components: [] });
        return await tellPrivately(i, `❌ ${out.message}`);
      }
      await M.discord.followup(i.application_id, i.token, offerBody(out));   // the offer goes out for everyone to see
      return await M.discord.editOriginal(i.application_id, i.token, { content: "📨 Offer sent! It's posted in the channel. See your open trades any time with `/trades`.", components: [] });
    }
    let view;
    const field = action === "coins" ? "coins" : action;
    const val = action === "coins" ? values : (values || []).join(",");
    const out = await M.mutate((m) => { const r = M.editTradeDraft(m, user, draft, field, val); if (r.ok) { view = M.tradeDraftView(m, draft); r.noSave = false; } return r; }, `Market: ${user.name} edits a trade`);
    if (!out.ok) {
      if (out.gone) return await M.discord.editOriginal(i.application_id, i.token, { content: `❌ ${out.message}`, components: [] });
      return await tellPrivately(i, `❌ ${out.message}`);
    }
    await M.discord.editOriginal(i.application_id, i.token, view);
  } catch (e) {
    console.error(e);
    await tellPrivately(i, `❌ Something went wrong, try again. (${e.message})`);
  }
}

async function runSwapAnswer(i, user, swapId, accept) {
  try {
    const out = await M.mutate(earn(user.id, (m) => M.answerSwap(m, user, swapId, accept)), `Market: swap ${accept ? "accepted" : "answered"}`);
    if (out.ok || out.gone) {
      await M.discord.editOriginal(i.application_id, i.token, { content: out.message + badgeText(out.badges, out.quests), components: [], allowed_mentions: NO_PINGS });
      if (out.ok && accept) await M.refreshBoardSafe();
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
    const home = process.env.GUILD_ID;
    if (home && interaction.guild_id && interaction.guild_id !== home && !OPEN_EVERYWHERE.has(name)) {
      // another server: point people to the home server instead of letting them play its market from here
      background(runCommand(interaction, away(name)));
      return res.json({ type: 5, data: { flags: EPHEMERAL } });
    }
    background(runCommand(interaction, run));
    return res.json({ type: 5, data: isPrivate(interaction) ? { flags: EPHEMERAL } : {} });
  }

  // 3 = button click
  if (interaction.type === 3) {
    const id = interaction.data.custom_id || "";
    const user = who(interaction);
    if (id.startsWith("claim:")) {
      background(runClaim(interaction, user, id.slice("claim:".length)));
      return res.json({ type: 6 });
    }
    if (id.startsWith("buy:")) {
      const [, num, price, buyer] = id.split(":");
      if (buyer && buyer !== user.id) return res.json({ type: 4, data: { content: "That button is for the person who ran `/buy`. Use `/buy` yourself to buy this cat.", flags: EPHEMERAL } });
      background(runBuy(interaction, user, Number(num), Number(price)));
      return res.json({ type: 6 });
    }
    if (id.startsWith("slot:buy:")) {
      background(runSlotBuy(interaction, user, Number(id.split(":")[2])));
      return res.json({ type: 6 });
    }
    if (id.startsWith("protect:buy:")) {
      const [, , cost, stamp] = id.split(":");
      if (stamp === undefined) return res.json({ type: 4, data: { content: "That button is from before an update. Open `/protect` again to buy protection.", flags: EPHEMERAL } });
      background(runProtectBuy(interaction, user, Number(cost), Number(stamp)));
      return res.json({ type: 6 });
    }
    if (id.startsWith("mycats:")) {
      const [, owner, page, viewer = owner] = id.split(":");   // whose cats, which page, who opened the list
      if (viewer !== user.id) return res.json({ type: 4, data: { content: "These are someone else's cats. Use `/mycats` to see yours!", flags: EPHEMERAL } });
      background(runMycatsPage(interaction, owner, Number(page)));
      return res.json({ type: 6 });
    }
    if (id.startsWith("fuse:")) {
      const [, tier, ids] = id.split(":");
      background(runFuse(interaction, user, tier, ids));
      return res.json({ type: 6 });
    }
    if (id.startsWith("role:buy:")) {
      background(runRoleBuy(interaction, user, id.slice("role:buy:".length)));
      return res.json({ type: 6 });
    }
    if (/^bank:buy:\d+$/.test(id)) return res.json({ type: 4, data: { content: "That button is from before an update. Open `/bank` again to buy a random cat.", flags: EPHEMERAL } });
    if (id.startsWith("bank:")) {
      background(runBank(interaction, user, id));
      return res.json({ type: 6 });
    }
    if (id.startsWith("rr:")) {
      background(runRoleToggle(interaction, user, id.slice(3)));
      return res.json({ type: 5, data: { flags: EPHEMERAL } });
    }
    if (id === "board:top20") {
      background(runBoardWide(interaction, user));
      return res.json({ type: 5, data: { flags: EPHEMERAL } });
    }
    if (id.startsWith("tb:coins:")) {   // a little form for coins (must open right away, no waiting)
      const draft = id.split(":")[2];
      return res.json({ type: 9, data: { custom_id: `tbm:${draft}`, title: "Add coins to the trade", components: [
        { type: 1, components: [{ type: 4, custom_id: "pay", label: "Coins YOU add (leave empty for none)", style: 1, required: false, max_length: 12, placeholder: "5000" }] },
        { type: 1, components: [{ type: 4, custom_id: "ask", label: "Coins you want FROM THEM (or empty)", style: 1, required: false, max_length: 12, placeholder: "0" }] },
      ] } });
    }
    if (id.startsWith("tb:")) {
      const [, action, draft] = id.split(":");
      background(runTradeBuilder(interaction, user, action, draft, interaction.data.values));
      return res.json({ type: 6 });
    }
    if (id.startsWith("swap:")) {
      const [, action, swapId] = id.split(":");
      background(runSwapAnswer(interaction, user, swapId, action === "accept"));
      return res.json({ type: 6 });
    }
    return res.json({ type: 4, data: { content: "That button doesn't do anything anymore.", flags: EPHEMERAL } });
  }

  // 5 = a form was submitted (the trade builder's coins)
  if (interaction.type === 5) {
    const id = interaction.data.custom_id || "";
    const user = who(interaction);
    if (id.startsWith("tbm:")) {
      const vals = Object.fromEntries((interaction.data.components || []).flatMap((r) => r.components || []).map((c) => [c.custom_id, c.value]));
      background(runTradeBuilder(interaction, user, "coins", id.slice(4), vals));
      return res.json({ type: 6 });
    }
    return res.json({ type: 4, data: { content: "That form doesn't do anything anymore.", flags: EPHEMERAL } });
  }

  return res.status(400).send("Unknown interaction type");
}
