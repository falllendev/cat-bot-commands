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
  SLOT_COST: 1000,           // price of a player's first extra cat slot
  SLOT_COST_GROWTH: 1.25,    // every further slot costs this many times more than the last
  MAX_EXTRA_SLOTS: 20,       // how many extra slots one player can buy
  DROP_MINUTES: 30,          // admin-spawned cats stay claimable at least this long
};

// Income per hour = value x DIVIDEND_RATE x the multiplier for the cat's rarity
export const TIER_INCOME = { Common: 1, Uncommon: 1.25, Rare: 1.5, Legendary: 2, Golden: 3 };

// The numbers the website's admin panel may change (with the limits it enforces)
export const TUNABLE = {
  START_COINS: { label: "Starting coins", min: 0, max: 1000000, int: true },
  DAILY_COINS: { label: "/daily reward (coins)", min: 0, max: 100000, int: true },
  DAILY_COOLDOWN_HOURS: { label: "/daily cooldown (hours)", min: 1, max: 168, int: true },
  MAX_OWNED: { label: "Cats a player can hold", min: 1, max: 200, int: true },
  DIVIDEND_RATE: { label: "Income per hour (share of value, 0.005 = 0.5%)", min: 0, max: 0.1 },
  BANK_SELL_RATE: { label: "Bank pays (share of value)", min: 0, max: 1 },
  BANK_HOLD_HOURS: { label: "Bank hold (hours)", min: 0, max: 168, int: true },
  VALUE_DRIFT: { label: "Hourly price swing (0.05 = 5%)", min: 0, max: 0.5 },
  GOLDEN_CHANCE: { label: "Golden cat chance (0.04 = 4%)", min: 0, max: 1 },
  SLOT_COST: { label: "First extra slot costs", min: 0, max: 1000000, int: true },
  SLOT_COST_GROWTH: { label: "Each slot costs this many times more", min: 1, max: 5 },
  MAX_EXTRA_SLOTS: { label: "Max extra slots", min: 0, max: 200, int: true },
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
  return { version: 1, nextId: 1, photos: {}, ownership: {}, acquired: {}, forSale: {}, users: {}, swaps: {}, listing: null, log: [], settings: {}, paused: false, drops: [], adminLog: [] };
}

function normalize(m) {
  const f = freshMarket();
  const out = { ...f, ...(m && typeof m === "object" ? m : {}) };
  for (const k of ["photos", "ownership", "acquired", "forSale", "users", "swaps"]) {
    if (!out[k] || typeof out[k] !== "object" || Array.isArray(out[k])) out[k] = {};
  }
  if (!Array.isArray(out.log)) out.log = [];
  if (!Array.isArray(out.drops)) out.drops = [];
  if (!Array.isArray(out.adminLog)) out.adminLog = [];
  if (!out.settings || typeof out.settings !== "object" || Array.isArray(out.settings)) out.settings = {};
  out.paused = out.paused === true;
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

// The numbers in force right now: the defaults above, plus anything changed in the admin panel
export function cfg(m) {
  const o = (m && m.settings) || {};
  const out = { ...SETTINGS };
  for (const [k, lim] of Object.entries(TUNABLE)) {
    const v = o[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= lim.min && v <= lim.max) out[k] = v;
  }
  out.TIER_INCOME = { ...TIER_INCOME };
  for (const [t, v] of Object.entries((o.TIER_INCOME && typeof o.TIER_INCOME === "object") ? o.TIER_INCOME : {})) {
    if (t in TIER_INCOME && typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 20) out.TIER_INCOME[t] = v;
  }
  return out;
}

export function tierOf(photo) {
  if (photo.tier === GOLDEN.name) return GOLDEN;
  return TIERS.find((t) => t.name === photo.tier) || TIERS[0];
}

export function rollTier(m) {
  if (rng() < cfg(m).GOLDEN_CHANCE) return GOLDEN;
  let r = rng() * TIERS.reduce((s, t) => s + t.weight, 0);
  for (const t of TIERS) { r -= t.weight; if (r < 0) return t; }
  return TIERS[0];
}

function pushLog(m, text) {
  m.log.unshift({ t: new Date().toISOString(), text });
  m.log = m.log.slice(0, SETTINGS.LOG_SIZE);
}

// Admin actions are noted here (kept apart from the public activity feed)
function adminNote(m, text) {
  m.adminLog.unshift({ t: new Date().toISOString(), text });
  m.adminLog = m.adminLog.slice(0, 50);
}

export function displayName(user) {
  return user?.global_name || user?.username || "someone";
}

export function ensureUser(m, id, name) {
  if (!m.users[id]) m.users[id] = { name: name || "someone", coins: cfg(m).START_COINS, lastDaily: null };
  if (name) m.users[id].name = name;
  return m.users[id];
}

// Gives a photo its Cat # and rarity the first time it is listed or claimed
export function ensurePhoto(m, file) {
  if (!m.photos[file]) {
    const tier = rollTier(m);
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

// What one cat pays its owner every hour
export function incomeOf(m, file) {
  const p = m.photos[file];
  if (!p) return 0;
  const S = cfg(m);
  return Math.round(p.value * S.DIVIDEND_RATE * (S.TIER_INCOME[p.tier] ?? 1));
}
export const incomePerHour = (m, uid) => ownedBy(m, uid).reduce((sum, f) => sum + incomeOf(m, f), 0);

// How many cats a player can hold: the base limit plus any slots they bought
export const slotCap = (m, uid) => cfg(m).MAX_OWNED + (m.users[uid]?.extraSlots || 0);
export function nextSlotCost(m, uid) {
  const S = cfg(m);
  const n = m.users[uid]?.extraSlots || 0;
  if (n >= S.MAX_EXTRA_SLOTS) return null;
  return Math.round(S.SLOT_COST * Math.pow(S.SLOT_COST_GROWTH, n));
}
const PAUSED_MSG = "The cat market is paused right now. Check back soon!";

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
  if (m.paused) return fail(PAUSED_MSG);
  ensureUser(m, user.id, user.name);
  const p = ensurePhoto(m, file);
  if (m.ownership[file]) return fail("Too late, someone already claimed this one!");
  const cap = slotCap(m, user.id);
  if (ownedBy(m, user.id).length >= cap) {
    return fail(`You already own the max of ${cap} cats. Sell or swap one first, or buy more room with \`/slots\`.`);
  }
  transfer(m, file, user.id);
  if (m.listing && m.listing.photo === file) m.listing = null;
  m.drops = m.drops.filter((d) => d.photo !== file);
  pushLog(m, `${user.name} claimed Cat #${p.id}`);
  return { ok: true, message: `✅ **Claimed by <@${user.id}>!** ${tierOf(p).emoji} **Cat #${p.id}** (${tierOf(p).name}) is worth about **${coins(p.value)} coins**.` };
}

export function daily(m, user, now = Date.now()) {
  const S = cfg(m);
  const u = ensureUser(m, user.id, user.name);
  if (u.lastDaily) {
    const wait = new Date(u.lastDaily).getTime() + S.DAILY_COOLDOWN_HOURS * HOUR - now;
    if (wait > 0) {
      const h = Math.floor(wait / HOUR), mins = Math.ceil((wait % HOUR) / 60000);
      return { noSave: true, ok: false, message: `You already collected today. Come back in ${h > 0 ? `${h}h ` : ""}${mins}m. You have **${coins(u.coins)} coins**.` };
    }
  }
  u.coins += S.DAILY_COINS;
  u.lastDaily = new Date(now).toISOString();
  return { ok: true, message: `💰 +${S.DAILY_COINS} coins! You now have **${coins(u.coins)} coins**.` };
}

export function sell(m, user, num, price, now = Date.now()) {
  if (m.paused) return fail(PAUSED_MSG);
  const S = cfg(m);
  const u = ensureUser(m, user.id, user.name);
  const file = findByNumber(m, num);
  if (!file || m.ownership[file] !== user.id) return fail(`You don't own Cat #${num}.`);
  const p = m.photos[file];

  if (price === undefined || price === null) {
    const held = now - new Date(m.acquired[file] || 0).getTime();
    if (held < S.BANK_HOLD_HOURS * HOUR) {
      const left = Math.ceil((S.BANK_HOLD_HOURS * HOUR - held) / HOUR);
      return fail(`The bank only buys cats you've owned for ${S.BANK_HOLD_HOURS}h. Try again in about ${left}h, or set a price: \`/sell cat:${num} price:...\`.`);
    }
    const pay = Math.floor(p.value * S.BANK_SELL_RATE);
    u.coins += pay;
    releaseToPool(m, file);
    pushLog(m, `${user.name} sold Cat #${p.id} to the bank`);
    return { ok: true, message: `🏦 <@${user.id}> sold ${label(m, file)} to the bank for **${coins(pay)} coins**. It goes back into the pool.` };
  }

  if (!Number.isInteger(price) || price < 1 || price > S.MAX_PRICE) return fail(`Pick a price between 1 and ${coins(S.MAX_PRICE)} coins.`);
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
  if (m.paused) return fail(PAUSED_MSG);
  const u = ensureUser(m, user.id, user.name);
  const file = findByNumber(m, num);
  const sale = file && m.forSale[file];
  if (!sale || !m.ownership[file]) return fail(`Cat #${num} isn't for sale.`);
  if (m.ownership[file] !== sale.seller) { delete m.forSale[file]; return fail(`Cat #${num} isn't for sale anymore.`); }
  if (sale.seller === user.id) return fail("That's your own cat! Use `/unsell` to take it off the market.");
  const cap = slotCap(m, user.id);
  if (ownedBy(m, user.id).length >= cap) return fail(`You already own the max of ${cap} cats. Buy more room with \`/slots\`.`);
  if (u.coins < sale.price) return fail(`You need **${coins(sale.price)} coins** but only have **${coins(u.coins)}**.`);
  const seller = ensureUser(m, sale.seller);
  u.coins -= sale.price;
  seller.coins += sale.price;
  transfer(m, file, user.id);
  pushLog(m, `${user.name} bought Cat #${m.photos[file].id} from ${seller.name} for ${coins(sale.price)}`);
  return { ok: true, message: `🤝 <@${user.id}> bought ${label(m, file)} from <@${sale.seller}> for **${coins(sale.price)} coins**.` };
}

export function buySlot(m, user, expectedCost) {
  const u = ensureUser(m, user.id, user.name);
  const S = cfg(m);
  const cost = nextSlotCost(m, user.id);
  if (cost === null) return fail(`You already unlocked every extra slot (${S.MAX_EXTRA_SLOTS}).`);
  if (expectedCost !== undefined && Number(expectedCost) !== cost) return fail(`The price changed to **${coins(cost)} coins**. Open \`/slots\` again to see the current price.`);
  if (u.coins < cost) return fail(`The next slot costs **${coins(cost)} coins** but you only have **${coins(u.coins)}**.`);
  u.coins -= cost;
  u.extraSlots = (u.extraSlots || 0) + 1;
  pushLog(m, `${user.name} bought a cat slot`);
  return { ok: true, message: `🐾 **Slot unlocked!** You can now hold **${slotCap(m, user.id)} cats**. You have **${coins(u.coins)} coins** left.` };
}

function newSwapId() {
  return Math.floor(rng() * 36 ** 6).toString(36).padStart(6, "0");
}

export function proposeSwap(m, user, giveNum, wantNum, now = Date.now()) {
  if (m.paused) return fail(PAUSED_MSG);
  const S = cfg(m);
  ensureUser(m, user.id, user.name);
  const give = findByNumber(m, giveNum);
  const want = findByNumber(m, wantNum);
  if (!give || m.ownership[give] !== user.id) return fail(`You don't own Cat #${giveNum}.`);
  if (!want || !m.ownership[want]) return fail(`Nobody owns Cat #${wantNum} yet. You can't swap for it.`);
  const to = m.ownership[want];
  if (to === user.id) return fail("You already own that cat!");
  const mine = Object.values(m.swaps).filter((s) => s.from === user.id).length;
  if (mine >= S.MAX_PENDING_SWAPS) return fail(`You already have ${S.MAX_PENDING_SWAPS} open swap offers. Wait for answers first.`);
  let id = newSwapId();
  while (m.swaps[id]) id = newSwapId();
  m.swaps[id] = { from: user.id, to, give, want, at: new Date(now).toISOString() };
  return {
    ok: true,
    swapId: id,
    to,
    message: `🔄 <@${to}>, <@${user.id}> wants to swap their ${label(m, give)} (worth ~${coins(m.photos[give].value)}) for your ${label(m, want)} (worth ~${coins(m.photos[want].value)}). Offer expires in ${S.SWAP_EXPIRE_HOURS}h.`,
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
  if (m.paused) return fail(PAUSED_MSG);
  if (now - new Date(s.at).getTime() > cfg(m).SWAP_EXPIRE_HOURS * HOUR) {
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
// Posting a cat for people to claim (used by the hourly tick and by admin "spawn")
// =====================================================================
function listingBody(p, file, headline = "New listing") {
  const t = tierOf(p);
  return {
    content:
      `${t.emoji} **${headline}: Cat #${p.id}** (${t.name})${t.name === "Golden" ? " ✨ GOLDEN CAT ✨" : ""}\n` +
      `Worth about **${coins(p.value)} coins**. First to click claims it for free!\n${photoUrl(file)}`,
    components: [{ type: 1, components: [{ type: 2, style: 3, label: "Claim this cat", emoji: { name: "🐾" }, custom_id: `claim:${file}` }] }],
    allowed_mentions: { parse: [] },
  };
}

const expiredBody = (file) => ({ content: `⌛ **Expired.** Nobody claimed this one in time.\n${photoUrl(file)}`, components: [], allowed_mentions: { parse: [] } });

// =====================================================================
// Hourly tick: prices move, income is paid, a new cat is listed
// =====================================================================
export async function runTick() {
  const channelId = process.env.MARKET_CHANNEL_ID;
  if (!channelId) throw new Error("MARKET_CHANNEL_ID is not set");
  const images = await listImages();
  const imageSet = new Set(images);
  const summary = { removed: 0, dividends: 0, expiredSwaps: 0, listed: null, expiredListing: false, expiredDrops: 0, paused: false };

  // Step 1: update the numbers and choose what to list
  const step1 = await mutate((m) => {
    if (m.paused) { summary.paused = true; return { noSave: true, paused: true }; }
    summary.paused = false; summary.removed = 0; summary.dividends = 0; summary.expiredSwaps = 0; summary.listed = null;   // (this function can run again after a conflict)
    const S = cfg(m);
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
    m.drops = m.drops.filter((d) => imageSet.has(d.photo));
    for (const [id, s] of Object.entries(m.swaps)) {
      if (!m.photos[s.give] || !m.photos[s.want] || now - new Date(s.at).getTime() > S.SWAP_EXPIRE_HOURS * HOUR) {
        delete m.swaps[id]; summary.expiredSwaps++;
      }
    }

    // prices drift
    for (const p of Object.values(m.photos)) {
      const next = p.value * (1 + (rng() * 2 - 1) * S.VALUE_DRIFT);
      p.value = Math.round(Math.min(S.MAX_VALUE, Math.max(S.MIN_VALUE, next)));
    }

    // income: every cat pays its owner (rarer cats pay more)
    for (const [file, owner] of Object.entries(m.ownership)) {
      const pay = incomeOf(m, file);
      if (pay > 0) { ensureUser(m, owner).coins += pay; summary.dividends += pay; }
    }

    // admin-spawned cats that nobody claimed in time
    const due = m.drops.filter((d) => now - new Date(d.at).getTime() >= S.DROP_MINUTES * 60000);
    m.drops = m.drops.filter((d) => !due.includes(d));

    // new listing
    const prev = m.listing;
    const listable = images.filter((f) => f.length <= 80);   // button ids are limited to 100 characters
    const open = new Set(m.drops.map((d) => d.photo));
    const free = listable.filter((f) => !m.ownership[f] && f !== prev?.photo && !open.has(f));
    const pool = free.length ? free : listable.filter((f) => !m.ownership[f] && !open.has(f));
    let listing = null;
    if (pool.length) {
      const file = pool[Math.floor(rng() * pool.length)];
      const p = ensurePhoto(m, file);
      listing = { photo: file, messageId: null, channelId, postedAt: new Date(now).toISOString() };
      m.listing = listing;
      summary.listed = { file, id: p.id, tier: p.tier, value: p.value };
    }
    return { prev, due, listing, p: listing ? { ...m.photos[listing.photo] } : null };
  }, "Market tick");
  if (step1.paused) return summary;

  // Step 2: post the listing
  if (step1.listing) {
    const msg = await discord.postMessage(channelId, listingBody(step1.p, step1.listing.photo));
    // Step 3: remember the message so it can be marked expired next hour
    await mutate((m) => {
      if (m.listing?.photo !== step1.listing.photo) return { noSave: true };
      m.listing.messageId = msg.id;
      return { ok: true };
    }, "Market tick: save listing");
  }

  // Step 4: the previous listing and any old drops, if nobody claimed them, are closed
  const toClose = [step1.prev, ...step1.due].filter((x) => x && x.messageId && x.channelId);
  if (toClose.length) {
    try {
      const { market } = await readMarket();
      for (const d of toClose) {
        if (market.ownership[d.photo]) continue;
        try {
          await discord.editMessage(d.channelId, d.messageId, expiredBody(d.photo));
          if (d === step1.prev) summary.expiredListing = true; else summary.expiredDrops++;
        } catch (e) { /* best effort only */ }
      }
    } catch (e) { /* best effort only */ }
  }
  return summary;
}

// =====================================================================
// Admin tools (used by /api/admin, the website's admin panel)
// =====================================================================
const UID_RE = /^\d{15,25}$/;
const NOT_AN_ID = "That doesn't look like a Discord user ID (it should be 17 to 20 digits).";

// An existing player, or a brand-new one given by Discord ID
function adminUser(m, uid) {
  uid = String(uid || "");
  if (!m.users[uid] && !UID_RE.test(uid)) return null;
  return ensureUser(m, uid);
}
const whoIs = (m, uid) => m.users[uid]?.name || `user ${uid}`;

export function adminCoins(m, uid, mode, amount) {
  const u = adminUser(m, uid);
  if (!u) return fail(NOT_AN_ID);
  const n = Number(amount);
  if (amount === "" || amount === null || typeof amount === "boolean" || !Number.isInteger(n) || n < 0 || n > 1e9) return fail("Coins must be a whole number from 0 to 1,000,000,000.");
  const before = u.coins;
  if (mode === "add") u.coins += n;
  else if (mode === "remove") u.coins = Math.max(0, u.coins - n);
  else if (mode === "set") u.coins = n;
  else return fail("Pick add, remove or set.");
  adminNote(m, `Coins for ${u.name}: ${coins(before)} → ${coins(u.coins)} (${mode} ${coins(n)})`);
  return { ok: true, message: `${u.name} now has ${coins(u.coins)} coins (was ${coins(before)}).` };
}

export function adminSlots(m, uid, extra) {
  const u = adminUser(m, uid);
  if (!u) return fail(NOT_AN_ID);
  const n = Number(extra);
  if (extra === "" || extra === null || !Number.isInteger(n) || n < 0 || n > 200) return fail("Extra slots must be a whole number from 0 to 200.");
  u.extraSlots = n;
  adminNote(m, `Extra slots for ${u.name} set to ${n}`);
  return { ok: true, message: `${u.name} can now hold ${slotCap(m, uid)} cats.` };
}

// Gives a cat (by Cat number, or a photo that isn't in the market yet) to a player, taking it from its owner if needed
export function adminGiveCat(m, uid, { num, file } = {}) {
  const u = adminUser(m, uid);
  if (!u) return fail(NOT_AN_ID);
  const f = (num !== undefined && num !== null && num !== "") ? findByNumber(m, num) : file;
  if (!f) return fail("I can't find that cat.");
  const p = ensurePhoto(m, f);
  const from = m.ownership[f];
  if (from === uid) return fail(`${u.name} already owns Cat #${p.id}.`);
  transfer(m, f, uid);
  m.drops = m.drops.filter((d) => d.photo !== f);
  for (const [id, s] of Object.entries(m.swaps)) if (s.give === f || s.want === f) delete m.swaps[id];
  adminNote(m, `Gave Cat #${p.id} to ${u.name}${from ? ` (from ${whoIs(m, from)})` : ""}`);
  return { ok: true, message: `Cat #${p.id} now belongs to ${u.name}${from ? ` (it was ${whoIs(m, from)}'s)` : ""}.` };
}

export function adminTakeCat(m, num) {
  const f = findByNumber(m, num);
  const owner = f && m.ownership[f];
  if (!owner) return fail(`Nobody owns Cat #${num}.`);
  const p = m.photos[f];
  releaseToPool(m, f);
  for (const [id, s] of Object.entries(m.swaps)) if (s.give === f || s.want === f) delete m.swaps[id];
  adminNote(m, `Took Cat #${p.id} from ${whoIs(m, owner)} (back in the pool)`);
  return { ok: true, message: `Cat #${p.id} was taken from ${whoIs(m, owner)} and is back in the pool.` };
}

export function adminSetSettings(m, values) {
  if (!values || typeof values !== "object" || Array.isArray(values)) return fail("No settings were sent.");
  const next = { ...m.settings, ...(m.settings.TIER_INCOME ? { TIER_INCOME: { ...m.settings.TIER_INCOME } } : {}) };
  const errors = [];
  const bad = (v) => v === "" || v === null || typeof v === "boolean" || !Number.isFinite(Number(v));
  for (const [k, v] of Object.entries(values)) {
    if (k === "TIER_INCOME") {
      if (!v || typeof v !== "object") { errors.push("Rarity income needs a number for each rarity."); continue; }
      for (const [t, x] of Object.entries(v)) {
        if (!(t in TIER_INCOME)) { errors.push(`Unknown rarity "${t}".`); continue; }
        if (bad(x) || Number(x) < 0 || Number(x) > 20) { errors.push(`${t} income multiplier must be from 0 to 20.`); continue; }
        (next.TIER_INCOME ||= {})[t] = Number(x);
      }
      continue;
    }
    const lim = TUNABLE[k];
    if (!lim) { errors.push(`Unknown setting "${k}".`); continue; }
    const n = Number(v);
    if (bad(v) || n < lim.min || n > lim.max || (lim.int && !Number.isInteger(n))) {
      errors.push(`${lim.label}: use ${lim.int ? "a whole number" : "a number"} from ${lim.min} to ${lim.max}.`);
      continue;
    }
    next[k] = n;
  }
  if (errors.length) return fail(errors.join(" "));
  // numbers equal to the default are dropped so market.json stays tidy
  for (const k of Object.keys(TUNABLE)) if (next[k] === SETTINGS[k]) delete next[k];
  if (next.TIER_INCOME) {
    for (const t of Object.keys(next.TIER_INCOME)) if (next.TIER_INCOME[t] === TIER_INCOME[t]) delete next.TIER_INCOME[t];
    if (!Object.keys(next.TIER_INCOME).length) delete next.TIER_INCOME;
  }
  m.settings = next;
  adminNote(m, "Changed economy settings");
  return { ok: true, message: "Settings saved." };
}

export function adminResetSettings(m) {
  m.settings = {};
  adminNote(m, "Economy settings reset to defaults");
  return { ok: true, message: "Settings are back to the defaults." };
}

export function adminSetPaused(m, paused) {
  m.paused = paused === true;
  adminNote(m, m.paused ? "Market paused" : "Market resumed");
  return { ok: true, message: m.paused ? "Market paused. No new cats, income or trades until you resume." : "Market is running again." };
}

// Wipes one player: cats go back to the pool, coins back to the starting amount
export function adminResetPlayer(m, uid) {
  uid = String(uid || "");
  const owned = ownedBy(m, uid);
  if (!m.users[uid] && !owned.length) return fail("That player isn't in the market.");
  const name = whoIs(m, uid);
  for (const f of owned) releaseToPool(m, f);
  for (const [id, s] of Object.entries(m.swaps)) if (s.from === uid || s.to === uid) delete m.swaps[id];
  m.users[uid] = { name: m.users[uid]?.name || "someone", coins: cfg(m).START_COINS, lastDaily: null };
  adminNote(m, `Reset ${name} (${owned.length} cats returned)`);
  return { ok: true, message: `${name} was reset: ${owned.length} cat${owned.length === 1 ? "" : "s"} returned to the pool, coins back to ${coins(cfg(m).START_COINS)}.` };
}

// Posts a special listing right now. The cat stays claimable until someone takes it or a later tick closes it.
export async function spawnCat({ file, tier, value } = {}) {
  const channelId = process.env.MARKET_CHANNEL_ID;
  if (!channelId) throw new Error("MARKET_CHANNEL_ID is not set");
  const images = await listImages();
  const out = await mutate((m) => {
    const S = cfg(m);
    let pick = file;
    const open = new Set(m.drops.map((d) => d.photo));
    if (pick) {
      if (!images.includes(pick)) return fail(`I can't find the photo "${pick}" in the repo.`);
    } else {
      const free = images.filter((f) => f.length <= 80 && !m.ownership[f] && f !== m.listing?.photo && !open.has(f));
      if (!free.length) return fail("Every cat photo is already owned or up for claiming.");
      pick = free[Math.floor(rng() * free.length)];
    }
    if (pick.length > 80) return fail("That file name is too long for a claim button (80 characters max). Rename the photo first.");
    if (m.ownership[pick]) return fail("Someone already owns that cat.");
    if (m.listing?.photo === pick || open.has(pick)) return fail("That cat is already up for claiming.");
    const p = ensurePhoto(m, pick);
    if (tier) {
      const t = tier === GOLDEN.name ? GOLDEN : TIERS.find((x) => x.name === tier);
      if (!t) return fail(`Unknown rarity "${tier}".`);
      if (p.tier !== t.name) { p.tier = t.name; p.value = Math.round(t.min + rng() * (t.max - t.min)); }
    }
    if (value !== undefined && value !== null && value !== "") {
      const v = Number(value);
      if (!Number.isInteger(v) || v < S.MIN_VALUE || v > S.MAX_VALUE) return fail(`Value must be a whole number from ${S.MIN_VALUE} to ${S.MAX_VALUE}.`);
      p.value = v;
    }
    m.drops.push({ photo: pick, messageId: null, channelId, at: new Date().toISOString() });
    adminNote(m, `Spawned Cat #${p.id} (${p.tier}, ${coins(p.value)} coins)`);
    return { ok: true, file: pick, p: { ...p } };
  }, "Admin: spawn a cat");
  if (!out.ok) return out;
  let msg;
  try {
    msg = await discord.postMessage(channelId, listingBody(out.p, out.file, "Special drop"));
  } catch (e) {
    await mutate((m) => { m.drops = m.drops.filter((d) => d.photo !== out.file); return { ok: true }; }, "Admin: spawn failed");
    throw e;
  }
  await mutate((m) => {
    const d = m.drops.find((x) => x.photo === out.file && !x.messageId);
    if (!d) return { noSave: true };
    d.messageId = msg.id;
    return { ok: true };
  }, "Admin: save drop message");
  return { ok: true, message: `Spawned Cat #${out.p.id} (${out.p.tier}) in the market channel.`, file: out.file, cat: out.p };
}

export async function announce(text) {
  const channelId = process.env.MARKET_CHANNEL_ID;
  if (!channelId) throw new Error("MARKET_CHANNEL_ID is not set");
  const t = String(text || "").trim();
  if (!t) return fail("Type a message first.");
  if (t.length > 1500) return fail("Keep the announcement under 1,500 characters.");
  await discord.postMessage(channelId, { content: `📢 ${t}`, allowed_mentions: { parse: [] } });
  return { ok: true, message: "Announcement posted." };
}

// Everything the admin panel shows
export function adminSnapshot(m, images = []) {
  const S = cfg(m);
  const catRow = (file) => {
    const p = m.photos[file];
    return { file, id: p.id, tier: p.tier, value: p.value, income: incomeOf(m, file), owner: m.ownership[file] || null, forSale: m.forSale[file]?.price ?? null };
  };
  const ids = new Set([...Object.keys(m.users), ...Object.values(m.ownership)]);
  const players = [...ids].map((uid) => ({
    id: uid,
    name: m.users[uid]?.name || "someone",
    coins: m.users[uid]?.coins ?? 0,
    extraSlots: m.users[uid]?.extraSlots || 0,
    cap: slotCap(m, uid),
    income: incomePerHour(m, uid),
    worth: netWorth(m, uid),
    cats: ownedBy(m, uid).filter((f) => m.photos[f]).map(catRow).sort((a, b) => a.id - b.id),
  })).sort((a, b) => b.worth - a.worth);
  const pickTunable = (src) => Object.fromEntries(Object.keys(TUNABLE).map((k) => [k, src[k]]));
  return {
    players,
    cats: Object.keys(m.photos).map(catRow).sort((a, b) => a.id - b.id),
    unlisted: images.filter((f) => !m.photos[f]).sort(),
    images: [...images].sort(),
    tiers: [...TIERS.map((t) => t.name), GOLDEN.name],
    paused: m.paused,
    listing: m.listing ? { photo: m.listing.photo, id: m.photos[m.listing.photo]?.id ?? null } : null,
    drops: m.drops.length,
    tunable: TUNABLE,
    defaults: { ...pickTunable(SETTINGS), TIER_INCOME: { ...TIER_INCOME } },
    settings: { ...pickTunable(S), TIER_INCOME: { ...S.TIER_INCOME } },
    adminLog: m.adminLog.slice(0, 20),
  };
}
