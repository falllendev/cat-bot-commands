// Cat market: storage (market.json in the Cat-bot repo), Discord helpers, and all the game rules.
// Every change to market.json goes through mutate(), which re-reads and retries if two
// people click at the same moment, so nobody's claim or trade can overwrite someone else's.

const OWNER = "falllendev";
const REPO = "Cat-bot";
const GH = "https://api.github.com";
const DISCORD = "https://discord.com/api/v10";

// ---- Numbers you can tune ----
export const SETTINGS = {
  START_COINS: 500,          // coins a new player starts with
  DAILY_COINS: 100,          // /daily reward
  DAILY_COOLDOWN_HOURS: 20,
  MAX_OWNED: 20,             // photos one person can own
  BANK_SELL_RATE: 0.6,       // /sell with no price: bank pays this share of the cat's value
  BANK_HOLD_HOURS: 12,       // you must own a cat this long before the bank will buy it
  DIVIDEND_RATE: 0.005,      // every hour each owner earns this share of each cat's value
  VALUE_DRIFT: 0.05,         // values move up or down by up to this much every hour
  MIN_VALUE: 50,
  MAX_VALUE: 8000,
  MAX_PRICE: 100000,
  SWAP_EXPIRE_HOURS: 24,
  MAX_PENDING_SWAPS: 3,
  GOLDEN_CHANCE: 0.04,       // chance a new listing is a Golden cat
  LOG_SIZE: 40,
};

export const GOLDEN = { name: "Golden", emoji: "✨", min: 3000, max: 5000 };
export const TIERS = [
  { name: "Common", emoji: "⚪", weight: 60, min: 150, max: 350 },
  { name: "Uncommon", emoji: "🟢", weight: 25, min: 350, max: 650 },
  { name: "Rare", emoji: "🔵", weight: 12, min: 650, max: 1200 },
  { name: "Legendary", emoji: "🟣", weight: 3, min: 1500, max: 2500 },
];

let rng = Math.random;
export function setRandom(fn) { rng = fn || Math.random; }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HOUR = 3600 * 1000;

// =====================================================================
// GitHub storage
// =====================================================================
function ghHeaders() {
  return {
    Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "cat-bot-commands",
  };
}

export function freshMarket() {
  return { version: 1, nextId: 1, photos: {}, ownership: {}, acquired: {}, forSale: {}, users: {}, swaps: {}, listing: null, log: [] };
}

function normalize(m) {
  const f = freshMarket();
  const out = { ...f, ...(m && typeof m === "object" ? m : {}) };
  for (const k of ["photos", "ownership", "acquired", "forSale", "users", "swaps"]) {
    if (!out[k] || typeof out[k] !== "object" || Array.isArray(out[k])) out[k] = {};
  }
  if (!Array.isArray(out.log)) out.log = [];
  if (!Number.isInteger(out.nextId) || out.nextId < 1) out.nextId = 1;
  // Phase-1 leftovers (old file format) are tolerated
  delete out.currentListing;
  return out;
}

export async function readMarket() {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${GH}/repos/${OWNER}/${REPO}/contents/market.json`, {
        headers: ghHeaders(),
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 404) return { market: freshMarket(), sha: null };
      if (res.status >= 500) throw new Error(`GitHub read failed (${res.status})`);
      if (!res.ok) throw Object.assign(new Error(`GitHub read failed (${res.status})`), { permanent: true });
      const data = await res.json();
      let parsed = null;
      try { parsed = JSON.parse(Buffer.from(data.content || "", "base64").toString("utf-8")); } catch (e) { parsed = null; }
      return { market: normalize(parsed), sha: data.sha };
    } catch (e) {
      lastErr = e;
      if (e.permanent) throw e;
      await sleep(300 * attempt);
    }
  }
  throw lastErr;
}

async function writeMarket(market, sha, message) {
  const body = {
    message,
    content: Buffer.from(JSON.stringify(market, null, 2), "utf-8").toString("base64"),
  };
  if (sha) body.sha = sha;
  let res;
  try {
    res = await fetch(`${GH}/repos/${OWNER}/${REPO}/contents/market.json`, {
      method: "PUT",
      headers: { ...ghHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  } catch (e) {
    return { ok: false, transient: true };   // network hiccup: mutate() will try again
  }
  if (res.ok) return { ok: true };
  if (res.status >= 500) return { ok: false, transient: true };
  const err = await res.json().catch(() => ({}));
  const msg = String(err.message || "");
  if (res.status === 409 || (res.status === 422 && /sha/i.test(msg))) return { ok: false, conflict: true };
  throw new Error(`GitHub write failed (${res.status}) ${msg}`.trim());
}

// Reads the market, lets fn change it, saves. If somebody else saved first, starts over
// from the fresh copy. fn returns an object; return { noSave: true, ... } to skip saving.
export async function mutate(fn, message = "Update market", attempts = 5) {
  for (let i = 1; i <= attempts; i++) {
    const { market, sha } = await readMarket();
    const out = await fn(market);
    if (!out || out.noSave) return out;
    const w = await writeMarket(market, sha, message);
    if (w.ok) return out;
    await sleep(80 * i + Math.floor(rng() * 120));
  }
  throw new Error("The market is busy right now. Try again in a moment.");
}

export async function listImages() {
  const res = await fetch(`${GH}/repos/${OWNER}/${REPO}/contents/`, { headers: ghHeaders(), signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`GitHub list failed (${res.status})`);
  const files = await res.json();
  return files.filter((f) => f.type !== "dir" && /\.(jpe?g|png|gif)$/i.test(f.name)).map((f) => f.name);
}

export function photoUrl(file) {
  return `https://raw.githubusercontent.com/${OWNER}/${REPO}/main/${encodeURIComponent(file)}`;
}

// =====================================================================
// Discord helpers
// =====================================================================
async function discordCall(path, { method = "POST", body, bot = false } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (bot) headers.Authorization = `Bot ${process.env.DISCORD_BOT_TOKEN}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(`${DISCORD}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 429 && attempt < 3) {
      const data = await res.json().catch(() => ({}));
      await sleep(Math.min(((data.retry_after || 1) * 1000) + 100, 5000));
      continue;
    }
    if (res.status >= 500 && attempt < 3) { await sleep(500 * attempt); continue; }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Discord ${method} ${path.split("?")[0]} failed (${res.status}) ${text.slice(0, 200)}`);
    }
    return res.status === 204 ? null : await res.json().catch(() => null);
  }
}

export const discord = {
  postMessage: (channelId, body) => discordCall(`/channels/${channelId}/messages`, { body, bot: true }),
  editMessage: (channelId, messageId, body) => discordCall(`/channels/${channelId}/messages/${messageId}`, { method: "PATCH", body, bot: true }),
  editOriginal: (appId, token, body) => discordCall(`/webhooks/${appId}/${token}/messages/@original`, { method: "PATCH", body }),
  followup: (appId, token, body) => discordCall(`/webhooks/${appId}/${token}`, { body }),
  put: (path, body) => discordCall(path, { method: "PUT", body, bot: true }),
  get: (path) => discordCall(path, { method: "GET", bot: true }),
};

// =====================================================================
// Rules
// =====================================================================
export const coins = (n) => Math.round(n).toLocaleString("en-US");

export function tierOf(photo) {
  if (photo.tier === GOLDEN.name) return GOLDEN;
  return TIERS.find((t) => t.name === photo.tier) || TIERS[0];
}

export function rollTier() {
  if (rng() < SETTINGS.GOLDEN_CHANCE) return GOLDEN;
  let r = rng() * TIERS.reduce((s, t) => s + t.weight, 0);
  for (const t of TIERS) { r -= t.weight; if (r < 0) return t; }
  return TIERS[0];
}

function pushLog(m, text) {
  m.log.unshift({ t: new Date().toISOString(), text });
  m.log = m.log.slice(0, SETTINGS.LOG_SIZE);
}

export function displayName(user) {
  return user?.global_name || user?.username || "someone";
}

export function ensureUser(m, id, name) {
  if (!m.users[id]) m.users[id] = { name: name || "someone", coins: SETTINGS.START_COINS, lastDaily: null };
  if (name) m.users[id].name = name;
  return m.users[id];
}

// Gives a photo its Cat # and rarity the first time it is listed or claimed
export function ensurePhoto(m, file) {
  if (!m.photos[file]) {
    const tier = rollTier();
    m.photos[file] = {
      id: m.nextId++,
      tier: tier.name,
      value: Math.round(tier.min + rng() * (tier.max - tier.min)),
    };
  }
  return m.photos[file];
}

export function findByNumber(m, id) {
  for (const [file, p] of Object.entries(m.photos)) if (p.id === Number(id)) return file;
  return null;
}

export const ownedBy = (m, uid) => Object.entries(m.ownership).filter(([, o]) => o === uid).map(([f]) => f);
export const label = (m, file) => {
  const p = m.photos[file];
  return `${tierOf(p).emoji} **Cat #${p.id}**`;
};

export function netWorth(m, uid) {
  const wallet = m.users[uid]?.coins || 0;
  return wallet + ownedBy(m, uid).reduce((s, f) => s + (m.photos[f]?.value || 0), 0);
}

export function leaderboard(m, n = 10) {
  const ids = new Set([...Object.keys(m.users), ...Object.values(m.ownership)]);
  return [...ids]
    .map((uid) => ({ uid, worth: netWorth(m, uid), cats: ownedBy(m, uid).length }))
    .sort((a, b) => b.worth - a.worth)
    .slice(0, n);
}

function transfer(m, file, toUid) {
  m.ownership[file] = toUid;
  m.acquired[file] = new Date().toISOString();
  delete m.forSale[file];
}

function releaseToPool(m, file) {
  delete m.ownership[file];
  delete m.acquired[file];
  delete m.forSale[file];
}

const fail = (message) => ({ noSave: true, ok: false, message });

export function claim(m, user, file) {
  ensureUser(m, user.id, user.name);
  const p = ensurePhoto(m, file);
  if (m.ownership[file]) return fail("Too late, someone already claimed this one!");
  if (ownedBy(m, user.id).length >= SETTINGS.MAX_OWNED) {
    return fail(`You already own the max of ${SETTINGS.MAX_OWNED} cats. Sell or swap one first.`);
  }
  transfer(m, file, user.id);
  if (m.listing && m.listing.photo === file) m.listing = null;
  pushLog(m, `${user.name} claimed Cat #${p.id}`);
  return { ok: true, message: `✅ **Claimed by <@${user.id}>!** ${tierOf(p).emoji} **Cat #${p.id}** (${tierOf(p).name}) is worth about **${coins(p.value)} coins**.` };
}

export function daily(m, user, now = Date.now()) {
  const u = ensureUser(m, user.id, user.name);
  if (u.lastDaily) {
    const wait = new Date(u.lastDaily).getTime() + SETTINGS.DAILY_COOLDOWN_HOURS * HOUR - now;
    if (wait > 0) {
      const h = Math.floor(wait / HOUR), mins = Math.ceil((wait % HOUR) / 60000);
      return { noSave: true, ok: false, message: `You already collected today. Come back in ${h > 0 ? `${h}h ` : ""}${mins}m. You have **${coins(u.coins)} coins**.` };
    }
  }
  u.coins += SETTINGS.DAILY_COINS;
  u.lastDaily = new Date(now).toISOString();
  return { ok: true, message: `💰 +${SETTINGS.DAILY_COINS} coins! You now have **${coins(u.coins)} coins**.` };
}

export function sell(m, user, num, price, now = Date.now()) {
  const u = ensureUser(m, user.id, user.name);
  const file = findByNumber(m, num);
  if (!file || m.ownership[file] !== user.id) return fail(`You don't own Cat #${num}.`);
  const p = m.photos[file];

  if (price === undefined || price === null) {
    const held = now - new Date(m.acquired[file] || 0).getTime();
    if (held < SETTINGS.BANK_HOLD_HOURS * HOUR) {
      const left = Math.ceil((SETTINGS.BANK_HOLD_HOURS * HOUR - held) / HOUR);
      return fail(`The bank only buys cats you've owned for ${SETTINGS.BANK_HOLD_HOURS}h. Try again in about ${left}h, or set a price: \`/sell cat:${num} price:...\`.`);
    }
    const pay = Math.floor(p.value * SETTINGS.BANK_SELL_RATE);
    u.coins += pay;
    releaseToPool(m, file);
    pushLog(m, `${user.name} sold Cat #${p.id} to the bank`);
    return { ok: true, message: `🏦 <@${user.id}> sold ${label(m, file)} to the bank for **${coins(pay)} coins**. It goes back into the pool.` };
  }

  if (!Number.isInteger(price) || price < 1 || price > SETTINGS.MAX_PRICE) return fail(`Pick a price between 1 and ${coins(SETTINGS.MAX_PRICE)} coins.`);
  m.forSale[file] = { price, seller: user.id, at: new Date(now).toISOString() };
  pushLog(m, `${user.name} listed Cat #${p.id} for ${coins(price)}`);
  return { ok: true, message: `🏷️ <@${user.id}> is selling ${label(m, file)} (${tierOf(p).name}, worth about ${coins(p.value)}) for **${coins(price)} coins**. Grab it with \`/buy cat:${p.id}\`.` };
}

export function unsell(m, user, num) {
  const file = findByNumber(m, num);
  if (!file || m.ownership[file] !== user.id) return fail(`You don't own Cat #${num}.`);
  if (!m.forSale[file]) return fail(`Cat #${num} isn't for sale.`);
  delete m.forSale[file];
  return { ok: true, message: `↩️ <@${user.id}> took ${label(m, file)} off the market.` };
}

export function buy(m, user, num) {
  const u = ensureUser(m, user.id, user.name);
  const file = findByNumber(m, num);
  const sale = file && m.forSale[file];
  if (!sale || !m.ownership[file]) return fail(`Cat #${num} isn't for sale.`);
  if (m.ownership[file] !== sale.seller) { delete m.forSale[file]; return fail(`Cat #${num} isn't for sale anymore.`); }
  if (sale.seller === user.id) return fail("That's your own cat! Use `/unsell` to take it off the market.");
  if (ownedBy(m, user.id).length >= SETTINGS.MAX_OWNED) return fail(`You already own the max of ${SETTINGS.MAX_OWNED} cats.`);
  if (u.coins < sale.price) return fail(`You need **${coins(sale.price)} coins** but only have **${coins(u.coins)}**.`);
  const seller = ensureUser(m, sale.seller);
  u.coins -= sale.price;
  seller.coins += sale.price;
  transfer(m, file, user.id);
  pushLog(m, `${user.name} bought Cat #${m.photos[file].id} from ${seller.name} for ${coins(sale.price)}`);
  return { ok: true, message: `🤝 <@${user.id}> bought ${label(m, file)} from <@${sale.seller}> for **${coins(sale.price)} coins**.` };
}

function newSwapId() {
  return Math.floor(rng() * 36 ** 6).toString(36).padStart(6, "0");
}

export function proposeSwap(m, user, giveNum, wantNum, now = Date.now()) {
  ensureUser(m, user.id, user.name);
  const give = findByNumber(m, giveNum);
  const want = findByNumber(m, wantNum);
  if (!give || m.ownership[give] !== user.id) return fail(`You don't own Cat #${giveNum}.`);
  if (!want || !m.ownership[want]) return fail(`Nobody owns Cat #${wantNum} yet. You can't swap for it.`);
  const to = m.ownership[want];
  if (to === user.id) return fail("You already own that cat!");
  const mine = Object.values(m.swaps).filter((s) => s.from === user.id).length;
  if (mine >= SETTINGS.MAX_PENDING_SWAPS) return fail(`You already have ${SETTINGS.MAX_PENDING_SWAPS} open swap offers. Wait for answers first.`);
  let id = newSwapId();
  while (m.swaps[id]) id = newSwapId();
  m.swaps[id] = { from: user.id, to, give, want, at: new Date(now).toISOString() };
  return {
    ok: true,
    swapId: id,
    to,
    message: `🔄 <@${to}>, <@${user.id}> wants to swap their ${label(m, give)} (worth ~${coins(m.photos[give].value)}) for your ${label(m, want)} (worth ~${coins(m.photos[want].value)}). Offer expires in ${SETTINGS.SWAP_EXPIRE_HOURS}h.`,
  };
}

export function answerSwap(m, user, swapId, accept, now = Date.now()) {
  const s = m.swaps[swapId];
  if (!s) return { noSave: true, ok: false, gone: true, message: "This offer is no longer available." };
  if (user.id !== s.to && user.id !== s.from) return fail("This offer isn't for you.");
  if (!accept) {
    delete m.swaps[swapId];
    return { ok: true, done: true, message: user.id === s.from ? `❌ <@${s.from}> cancelled their swap offer.` : `❌ <@${s.to}> declined the swap offer from <@${s.from}>.` };
  }
  if (user.id !== s.to) return fail("Only the person being asked can accept.");
  if (now - new Date(s.at).getTime() > SETTINGS.SWAP_EXPIRE_HOURS * HOUR) {
    delete m.swaps[swapId];
    return { ok: true, done: true, message: "⌛ This swap offer expired." };
  }
  if (m.ownership[s.give] !== s.from || m.ownership[s.want] !== s.to) {
    delete m.swaps[swapId];
    return { ok: true, done: true, message: "❌ This offer is no longer valid, one of the cats changed hands." };
  }
  transfer(m, s.give, s.to);
  transfer(m, s.want, s.from);
  delete m.swaps[swapId];
  pushLog(m, `${m.users[s.from]?.name || "someone"} swapped Cat #${m.photos[s.give].id} for Cat #${m.photos[s.want].id} with ${m.users[s.to]?.name || "someone"}`);
  return { ok: true, done: true, message: `🎉 **Swap complete!** <@${s.from}> now has ${label(m, s.want)} and <@${s.to}> now has ${label(m, s.give)}.` };
}

// =====================================================================
// Hourly tick: prices move, dividends are paid, a new cat is listed
// =====================================================================
export async function runTick() {
  const channelId = process.env.MARKET_CHANNEL_ID;
  if (!channelId) throw new Error("MARKET_CHANNEL_ID is not set");
  const images = await listImages();
  const imageSet = new Set(images);
  const summary = { removed: 0, dividends: 0, expiredSwaps: 0, listed: null, expiredListing: false };

  // Step 1: update the numbers and choose what to list
  const step1 = await mutate((m) => {
    const now = Date.now();

    // photos deleted from the repo: refund owners, forget the cat
    for (const file of Object.keys(m.photos)) {
      if (imageSet.has(file)) continue;
      const owner = m.ownership[file];
      if (owner) ensureUser(m, owner).coins += Math.round(m.photos[file].value);
      releaseToPool(m, file);
      delete m.photos[file];
      summary.removed++;
    }
    for (const [id, s] of Object.entries(m.swaps)) {
      if (!m.photos[s.give] || !m.photos[s.want] || now - new Date(s.at).getTime() > SETTINGS.SWAP_EXPIRE_HOURS * HOUR) {
        delete m.swaps[id]; summary.expiredSwaps++;
      }
    }

    // prices drift
    for (const p of Object.values(m.photos)) {
      const next = p.value * (1 + (rng() * 2 - 1) * SETTINGS.VALUE_DRIFT);
      p.value = Math.round(Math.min(SETTINGS.MAX_VALUE, Math.max(SETTINGS.MIN_VALUE, next)));
    }

    // dividends
    for (const [file, owner] of Object.entries(m.ownership)) {
      const pay = Math.round(m.photos[file].value * SETTINGS.DIVIDEND_RATE);
      if (pay > 0) { ensureUser(m, owner).coins += pay; summary.dividends += pay; }
    }

    // new listing
    const prev = m.listing;
    const listable = images.filter((f) => f.length <= 80);   // button ids are limited to 100 characters
    const free = listable.filter((f) => !m.ownership[f] && f !== prev?.photo);
    const pool = free.length ? free : listable.filter((f) => !m.ownership[f]);
    let listing = null;
    if (pool.length) {
      const file = pool[Math.floor(rng() * pool.length)];
      const p = ensurePhoto(m, file);
      listing = { photo: file, messageId: null, channelId, postedAt: new Date(now).toISOString() };
      m.listing = listing;
      summary.listed = { file, id: p.id, tier: p.tier, value: p.value };
    }
    return { prev, listing, p: listing ? { ...m.photos[listing.photo] } : null };
  }, "Market tick");

  // Step 2: post the listing
  if (step1.listing) {
    const p = step1.p;
    const t = tierOf(p);
    const msg = await discord.postMessage(channelId, {
      content:
        `${t.emoji} **New listing: Cat #${p.id}** (${t.name})${t.name === "Golden" ? " ✨ GOLDEN CAT ✨" : ""}\n` +
        `Worth about **${coins(p.value)} coins**. First to click claims it for free!\n${photoUrl(step1.listing.photo)}`,
      components: [{ type: 1, components: [{ type: 2, style: 3, label: "Claim this cat", emoji: { name: "🐾" }, custom_id: `claim:${step1.listing.photo}` }] }],
      allowed_mentions: { parse: [] },
    });
    // Step 3: remember the message so it can be marked expired next hour
    await mutate((m) => {
      if (m.listing?.photo !== step1.listing.photo) return { noSave: true };
      m.listing.messageId = msg.id;
      return { ok: true };
    }, "Market tick: save listing");
  }

  // Step 4: the previous listing, if nobody claimed it, is closed
  const prev = step1.prev;
  if (prev?.messageId && prev.channelId) {
    try {
      const { market } = await readMarket();
      if (!market.ownership[prev.photo]) {
        await discord.editMessage(prev.channelId, prev.messageId, { content: `⌛ **Expired.** Nobody claimed this one in time.\n${photoUrl(prev.photo)}`, components: [], allowed_mentions: { parse: [] } });
        summary.expiredListing = true;
      }
    } catch (e) { /* best effort only */ }
  }
  return summary;
}
