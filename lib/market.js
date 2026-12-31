// Cat market: storage (market.json in the Cat-bot repo), Discord helpers, and all the game rules.
// Every change to market.json goes through mutate(), which re-reads and retries if two
// people click at the same moment, so nobody's claim or trade can overwrite someone else's.

import crypto from "node:crypto";

const OWNER = "falllendev";
const REPO = "Cat-bot";
const GH = "https://api.github.com";
const DISCORD = "https://discord.com/api/v10";

// ---- Numbers you can tune ----
export const SETTINGS = {
  START_COINS: 5000,         // coins a new player starts with
  DAILY_COINS: 1000,         // /daily reward
  DAILY_COOLDOWN_HOURS: 20,
  MAX_OWNED: 20,             // photos one person can own
  BANK_SELL_RATE: 0.6,       // /sell with no price: bank pays this share of the cat's value
  BANK_HOLD_HOURS: 12,       // you must own a cat this long before the bank will buy it
  BANK_RANDOM_COST: 10000,   // /bank: price of a random cat from the vault of unclaimed cats (0 = off)
  BANK_RANDOM_PER_DAY: 5,    // /bank: random cats one player can buy per 24 hours
  DIVIDEND_RATE: 0.12,       // share of a cat's value it earns its owner PER HOUR (paid continuously, every minute). Was 0.15 before the Dec 2026 balance pass. From Season 3: 0.03 (see SEASON3_DEFAULTS)
  VALUE_DRIFT: 0.05,         // values move up or down by up to this much every hour
  VALUE_PULL: 0,             // ...and drift back toward the middle of their rarity's range by this share every hour (0 = off), so a Common stays cheaper than a Golden. From Season 3: 0.03
  MIN_VALUE: 500,
  MAX_VALUE: 250000,         // (room for 💎 Ultra cats, worth 100k-150k)
  MAX_PRICE: Number.MAX_SAFE_INTEGER,   // highest /sell and /trade price: no real limit (about 9 quadrillion, the biggest exact whole number)
  SWAP_EXPIRE_HOURS: 24,
  MAX_PENDING_SWAPS: 3,
  GOLDEN_CHANCE: 0.04,       // chance a new listing is a Golden cat
  LOG_SIZE: 40,
  SLOT_COST: 10000,          // price of a player's first extra cat slot
  SLOT_COST_GROWTH: 1.25,    // every further slot costs this many times more than the last
  MAX_EXTRA_SLOTS: 20,       // how many extra slots one player can buy
  DROP_MINUTES: 30,          // admin-spawned cats stay claimable at least this long

  // /pet: petting a cat pays a bonus. Limits are per player, and each cat needs a rest between pets.
  PET_COOLDOWN_MINUTES: 60,  // one cat can be petted this often
  PET_MAX_PER_HOUR: 3,       // pets one player can give per hour (set 0 to switch /pet off)
  PET_MAX_PER_DAY: 12,       // pets one player can give per 24 hours
  PET_REWARD_HOURS: 0.3,     // a pet pays this share of the cat's hourly income (0.3 = 30%)
  PET_MIN_COINS: 50,         // a pet never pays less than this
  PET_LUCKY_CHANCE: 0.1,     // chance a pet pays double

  // /steal: very hard and very rare on purpose. A try costs coins; most tries fail.
  STEAL_ENABLED: 1,          // 1 = stealing is on, 0 = off
  STEAL_COST: 2000,          // paid up front for every try, win or lose
  STEAL_SUCCESS_CHANCE: 0.06, // a try on a typical Common cat works 6% of the time; cats that earn more are harder (see stealChance)
  STEAL_CAUGHT_CHANCE: 0.5,  // of the tries that fail, this share get the thief caught (the rest slip away quietly)
  STEAL_COOLDOWN_HOURS: 12,  // wait between tries
  STEAL_CAUGHT_COOLDOWN_HOURS: 24, // wait after being caught
  STEAL_IMMUNITY_HOURS: 24,  // a player who was robbed can't be targeted again for this long
  STEAL_FINE_PERCENT: 0.1,   // caught thieves pay this share of their coins to the victim...
  STEAL_FINE_MIN: 2000,      // ...but at least this much (if they have it)
  STEAL_JAIL_HOURS: 12,      // a caught thief's cat is locked in cat jail this long (no income, can't be sold or swapped)
  STEAL_SHIELD_DAMAGE_HOURS: 6, // robbing a protected player can't get a cat, but knocks this much off their protection (0 = protected players can't be targeted at all)

  // /protect: guards against stealing
  PROTECT_COST: 10000,       // price of one protection period
  PROTECT_HOURS: 24,         // length of one period
  PROTECT_MAX_HOURS: 72,     // protection can be stacked up to this much in total

  // /daily streaks: collect again within STREAK_GRACE_HOURS to keep the streak going
  STREAK_BONUS_PER_DAY: 0.1, // each day of streak adds 10% to /daily...
  STREAK_MAX_BONUS: 1,       // ...up to +100% (double)
  STREAK_GRACE_HOURS: 48,

  BADGE_REWARD: 2500,        // coins for every new badge
  SHOP_CATNIP_COST: 10000,   // the other shop prices follow the cat's income (see SHOP)

  // Cat editions: when every photo has an owner, the market lists copies ("Edition 2", "Edition 3"...)
  // of existing photos so it never runs dry. Each copy is its own cat with its own number and rarity.
  MAX_EDITIONS: 5,           // most copies of one photo, counting the original (1 = editions off). From Season 3: 15

  // 🎄 December event (Dec 1-25, Detroit time): some new cats are Holiday cats, and a free 🎁 advent gift drops once a day
  HOLIDAY_EVENT: 1,          // 1 = runs every Dec 1-25, 0 = off
  HOLIDAY_CHANCE: 0.2,       // chance a new cat is a 🎄 Holiday cat while the event runs
  ADVENT_HOUR: 18,           // the advent gift comes with the first hourly tick from this hour on (Detroit time, 18 = 6 PM)
  ADVENT_HOLD_HOURS: 3,      // an unclaimed advent gift stays up at least this long

  // 📣 Invites: when someone new joins, a free welcome cat drops in the market, and whoever invited them
  // gets a big reward once the new person has stayed a while and used the bot once (so alts don't pay)
  JOIN_DROPS: 1,             // 1 = a welcome cat drops when someone new joins, 0 = off
  JOIN_DROP_MINUTES: 60,     // a welcome cat stays claimable at least this long
  JOIN_DROPS_PER_HOUR: 3,    // at most this many welcome drops an hour (stops a raid of alts flooding the market)
  INVITE_REWARDS: 1,         // 1 = inviters get rewarded, 0 = off
  INVITE_HOLD_HOURS: 24,     // the new member has to stay this long (and use the bot once) before the reward pays
  INVITE_COINS: 25000,       // coins the inviter gets per invite
  INVITE_GOLDEN_EVERY: 3,    // every Nth rewarded invite pays a Golden cat instead of Rare-or-better (0 = never)
  MIN_ACCOUNT_AGE_DAYS: 7,   // Discord accounts younger than this don't trigger drops or rewards (alt protection)

  // 🎁 Every new player gets a free Common cat the first time they use the bot (delivered within a few minutes)
  STARTER_CAT: 1,            // 1 = on, 0 = off

  // ❓ Mystery listings: the hourly cat's rarity is hidden and only rolled the moment someone claims it
  MYSTERY_LISTINGS: 1,       // 1 = on, 0 = off (special drops like welcome cats always show their rarity)

  // 🔀 /fuse: merge spare cats into one of the next rarity (0 = that rarity can't be fused)
  FUSE_COMMON: 3,            // Commons -> 1 Uncommon
  FUSE_UNCOMMON: 3,          // Uncommons -> 1 Rare
  FUSE_RARE: 4,              // Rares -> 1 Legendary
  FUSE_LEGENDARY: 5,         // Legendaries -> 1 Golden
  FUSE_GOLDEN: 4,            // Goldens -> 1 💎 Ultra (was 3 before Godly came out)
  FUSE_ULTRA: 3,             // Ultras -> 1 👑 Godly
  GODLY_MAX_CRAFTS: 3,       // 👑 how many Godly cats can ever be crafted (admin spawns with the code don't count)
  INCOME_SOFTCAP: 300000,    // 📉 income above this (per hour) only counts partly, so the leaders can't snowball forever (0 = off)
  INCOME_SOFTCAP_RATE: 0.5,  // ...how much of the income above it still counts (0.5 = half)
  QUEST_REWARD_SCALE: 1,     // 📜 multiplies every weekly quest reward (0 = quests off)
  COLLECTIONS_ON: 1,         // 🧩 collection income bonuses (1 = on, 0 = off)
  TREAT_TOP_BOOST: 1,        // 🐟 what a treat adds on 💎 Ultra / 👑 Godly cats (1 = double, 0.5 = +50%, 0 = treats not allowed on them)
  FUSE_ANNOUNCE: 0,          // post fuses in the market channel? 0 = never, 1 = Goldens + Ultras, 2 = Legendaries too
  ROLE_ANNOUNCE: 0,          // 👑 post in the market channel when someone buys a shop role (0 = off: it flooded the channel)
  ULTRA_ANNOUNCE: 1,         // 💎 always post when someone crafts an Ultra (1 = on, 0 = only if FUSE_ANNOUNCE says so)
};

// Income per hour = value x DIVIDEND_RATE x the multiplier for the cat's rarity
export const TIER_INCOME = { Common: 1, Uncommon: 1.25, Rare: 1.5, Legendary: 1.6, Golden: 2, Ultra: 2.5, Godly: 3.5 };   // Godly was 5 on launch night (too much)   // Legendary was 2, Golden 3 before the Dec 2026 balance pass

// The numbers the website's admin panel may change (with the limits it enforces)
export const TUNABLE = {
  START_COINS: { label: "Starting coins", min: 0, max: 1000000000, int: true },
  DAILY_COINS: { label: "/daily reward (coins)", min: 0, max: 100000000, int: true },
  DAILY_COOLDOWN_HOURS: { label: "/daily cooldown (hours)", min: 1, max: 168, int: true },
  MAX_OWNED: { label: "Cats a player can hold", min: 1, max: 200, int: true },
  DIVIDEND_RATE: { label: "Income per hour, paid every minute (share of a cat's value, 0.15 = 15%)", min: 0, max: 5 },
  BANK_SELL_RATE: { label: "Bank pays (share of value)", min: 0, max: 1 },
  BANK_HOLD_HOURS: { label: "Bank hold (hours)", min: 0, max: 168, int: true },
  BANK_RANDOM_COST: { label: "🎲 /bank: price of a random unclaimed cat from the vault (0 = off)", min: 0, max: 1000000000, int: true },
  BANK_RANDOM_PER_DAY: { label: "🎲 /bank: random cats one player can buy per 24 hours", min: 0, max: 100, int: true },
  VALUE_DRIFT: { label: "Hourly price swing (0.05 = 5%)", min: 0, max: 0.5 },
  VALUE_PULL: { label: "Hourly pull back toward the middle of a cat's rarity range (0.03 = 3%, 0 = off)", min: 0, max: 1 },
  GOLDEN_CHANCE: { label: "Golden cat chance (0.04 = 4%)", min: 0, max: 1 },
  SLOT_COST: { label: "First extra slot costs", min: 0, max: 1000000000, int: true },
  SLOT_COST_GROWTH: { label: "Each slot costs this many times more", min: 1, max: 5 },
  MAX_EXTRA_SLOTS: { label: "Max extra slots", min: 0, max: 200, int: true },
  PET_COOLDOWN_MINUTES: { label: "Pet: minutes before the same cat can be petted again", min: 0, max: 1440, int: true },
  PET_MAX_PER_HOUR: { label: "Pet: pets per player per hour (0 = /pet off)", min: 0, max: 100, int: true },
  PET_MAX_PER_DAY: { label: "Pet: pets per player per day", min: 0, max: 500, int: true },
  PET_REWARD_HOURS: { label: "Pet: reward (share of the cat's hourly income, 0.3 = 30%)", min: 0, max: 10 },
  PET_MIN_COINS: { label: "Pet: smallest reward (coins)", min: 0, max: 1000000, int: true },
  PET_LUCKY_CHANCE: { label: "Pet: chance of a double reward (0.1 = 10%)", min: 0, max: 1 },
  STEAL_ENABLED: { label: "Stealing on (1) or off (0)", min: 0, max: 1, int: true },
  STEAL_COST: { label: "Steal: cost of one try (coins)", min: 0, max: 1000000000, int: true },
  STEAL_SUCCESS_CHANCE: { label: "Steal: chance a try on a typical Common cat works (0.06 = 6%; better earners are harder)", min: 0, max: 1 },
  STEAL_CAUGHT_CHANCE: { label: "Steal: chance a failed try gets the thief caught", min: 0, max: 1 },
  STEAL_COOLDOWN_HOURS: { label: "Steal: hours between tries", min: 0, max: 720, int: true },
  STEAL_CAUGHT_COOLDOWN_HOURS: { label: "Steal: hours to wait after being caught", min: 0, max: 720, int: true },
  STEAL_IMMUNITY_HOURS: { label: "Steal: hours a robbed player is safe afterwards", min: 0, max: 720, int: true },
  STEAL_FINE_PERCENT: { label: "Steal: fine when caught (share of the thief's coins)", min: 0, max: 1 },
  STEAL_FINE_MIN: { label: "Steal: smallest fine (coins)", min: 0, max: 1000000000, int: true },
  STEAL_JAIL_HOURS: { label: "Steal: hours a caught thief's cat is in jail", min: 0, max: 720, int: true },
  STEAL_SHIELD_DAMAGE_HOURS: { label: "Steal: hours of protection a robbery attempt knocks off (0 = protected players can't be targeted)", min: 0, max: 720, int: true },
  PROTECT_COST: { label: "Protect: price of one period (coins)", min: 0, max: 1000000000, int: true },
  PROTECT_HOURS: { label: "Protect: hours per purchase", min: 1, max: 720, int: true },
  PROTECT_MAX_HOURS: { label: "Protect: most hours a player can stack", min: 1, max: 2160, int: true },
  STREAK_BONUS_PER_DAY: { label: "Streak: extra /daily per day of streak (0.1 = 10%)", min: 0, max: 5 },
  STREAK_MAX_BONUS: { label: "Streak: biggest /daily bonus (1 = +100%)", min: 0, max: 20 },
  STREAK_GRACE_HOURS: { label: "Streak: hours you have to collect /daily again", min: 21, max: 168, int: true },
  BADGE_REWARD: { label: "Coins for each new badge", min: 0, max: 100000000, int: true },
  SHOP_CATNIP_COST: { label: "Shop: Catnip price (coins)", min: 0, max: 1000000000, int: true },
  MAX_EDITIONS: { label: "Editions: most copies of one photo, counting the original (1 = off)", min: 1, max: 50, int: true },
  HOLIDAY_EVENT: { label: "🎄 December event on (1) or off (0), runs Dec 1-25", min: 0, max: 1, int: true },
  HOLIDAY_CHANCE: { label: "🎄 Chance a new cat is a Holiday cat (0.2 = 20%)", min: 0, max: 1 },
  ADVENT_HOUR: { label: "🎁 Advent gift hour, Detroit time (18 = 6 PM)", min: 0, max: 23, int: true },
  ADVENT_HOLD_HOURS: { label: "🎁 Hours an advent gift stays up", min: 1, max: 24, int: true },
  JOIN_DROPS: { label: "📣 Welcome cat drop when someone joins: on (1) or off (0)", min: 0, max: 1, int: true },
  JOIN_DROP_MINUTES: { label: "📣 Minutes a welcome cat stays claimable", min: 10, max: 1440, int: true },
  JOIN_DROPS_PER_HOUR: { label: "📣 Most welcome drops per hour", min: 1, max: 20, int: true },
  INVITE_REWARDS: { label: "📣 Invite rewards: on (1) or off (0)", min: 0, max: 1, int: true },
  INVITE_HOLD_HOURS: { label: "📣 Hours a new member must stay before the invite pays", min: 0, max: 336, int: true },
  INVITE_COINS: { label: "📣 Coins per rewarded invite", min: 0, max: 100000000, int: true },
  INVITE_GOLDEN_EVERY: { label: "📣 Every Nth rewarded invite pays a Golden cat (0 = never)", min: 0, max: 100, int: true },
  MIN_ACCOUNT_AGE_DAYS: { label: "📣 Youngest Discord account that counts, in days", min: 0, max: 365, int: true },
  STARTER_CAT: { label: "🎁 Free starter cat for new players: on (1) or off (0)", min: 0, max: 1, int: true },
  MYSTERY_LISTINGS: { label: "❓ Hourly cats hide their rarity until claimed: on (1) or off (0)", min: 0, max: 1, int: true },
  FUSE_COMMON: { label: "🔀 Commons needed for 1 Uncommon (0 = off)", min: 0, max: 20, int: true },
  FUSE_UNCOMMON: { label: "🔀 Uncommons needed for 1 Rare (0 = off)", min: 0, max: 20, int: true },
  FUSE_RARE: { label: "🔀 Rares needed for 1 Legendary (0 = off)", min: 0, max: 20, int: true },
  FUSE_LEGENDARY: { label: "🔀 Legendaries needed for 1 Golden (0 = off)", min: 0, max: 20, int: true },
  FUSE_GOLDEN: { label: "🔀 Goldens needed for 1 💎 Ultra (0 = off)", min: 0, max: 20, int: true },
  FUSE_ULTRA: { label: "🔀 Ultras needed for 1 👑 Godly (0 = off)", min: 0, max: 20, int: true },
  GODLY_MAX_CRAFTS: { label: "👑 How many Godly cats can ever be crafted (all servers, forever)", min: 0, max: 20, int: true },
  INCOME_SOFTCAP: { label: "📉 Income slowdown starts at (coins per hour, 0 = off)", min: 0, max: 100000000, int: true },
  INCOME_SOFTCAP_RATE: { label: "📉 How much income above that still counts (0.5 = half)", min: 0, max: 1 },
  QUEST_REWARD_SCALE: { label: "📜 Weekly quest rewards multiplier (0 = quests off)", min: 0, max: 20 },
  COLLECTIONS_ON: { label: "🧩 Collection bonuses (1 = on, 0 = off)", min: 0, max: 1, int: true },
  TREAT_TOP_BOOST: { label: "🐟 Treats on 💎 Ultra / 👑 Godly cats: 1 = double, 0.5 = +50%, 0 = not allowed", min: 0, max: 1 },
  FUSE_ANNOUNCE: { label: "🔀 Post fuses in the market channel: 0 = never, 1 = Goldens + Ultras only, 2 = Legendaries too", min: 0, max: 2, int: true },
  ROLE_ANNOUNCE: { label: "👑 Post in the market channel when someone buys a shop role: on (1) or off (0)", min: 0, max: 1, int: true },
  ULTRA_ANNOUNCE: { label: "💎 Always post in the market channel when someone crafts an Ultra: on (1) or off (0)", min: 0, max: 1, int: true },
};

export const GOLDEN = { name: "Golden", emoji: "✨", min: 30000, max: 50000 };
// 💎 Ultra: never rolled at random. Only an admin spawn with the secret Ultra code, or fusing Goldens.
export const ULTRA = { name: "Ultra", emoji: "💎", min: 100000, max: 150000 };
// 👑 Godly: the top. Only fusing Ultras (and only GODLY_MAX_CRAFTS ever), or an admin spawn with the same secret code.
export const GODLY = { name: "Godly", emoji: "👑", min: 1000000, max: 1500000 };
// Ultras and Godlies never go back into circulation (no market, no vault, no respawn)
export const isTop = (tier) => tier === "Ultra" || tier === "Godly";
export const TIERS = [
  { name: "Common", emoji: "⚪", weight: 60, min: 1500, max: 3500 },
  { name: "Uncommon", emoji: "🟢", weight: 25, min: 3500, max: 6500 },
  { name: "Rare", emoji: "🔵", weight: 12, min: 6500, max: 12000 },
  { name: "Legendary", emoji: "🟣", weight: 3, min: 15000, max: 25000 },
];

let rng = Math.random;
export function setRandom(fn) { rng = fn || Math.random; }
let clock = () => Date.now();
export function setClock(fn) { clock = fn || (() => Date.now()); }

// The economy file format. Version 1 was the first release (small numbers, income paid once an hour).
// Version 2: coins, cat values and prices are 10x bigger and income is paid every minute.
export const ECONOMY_VERSION = 2;
const ECONOMY_SCALE = 10;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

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
  return { version: 1, nextId: 1, photos: {}, ownership: {}, acquired: {}, forSale: {}, users: {}, swaps: {}, listing: null, log: [], settings: {}, paused: false, drops: [], adminLog: [], economy: ECONOMY_VERSION, jailed: {}, petAt: {}, board: null, respawn: [], treats: {} };
}

function normalize(m) {
  const f = freshMarket();
  const given = m && typeof m === "object" ? m : {};
  const out = { ...f, ...given };
  if (m && typeof m === "object" && !("economy" in given)) out.economy = 1;   // a file from the first release
  for (const k of ["photos", "ownership", "acquired", "forSale", "users", "swaps", "jailed", "petAt", "treats"]) {
    if (!out[k] || typeof out[k] !== "object" || Array.isArray(out[k])) out[k] = {};
  }
  if (!out.board || typeof out.board !== "object" || Array.isArray(out.board)) out.board = null;
  if (!Array.isArray(out.log)) out.log = [];
  if (!Array.isArray(out.drops)) out.drops = [];
  if (!Array.isArray(out.adminLog)) out.adminLog = [];
  // Cats waiting to come back to the market (sold to the bank, taken back by an admin). The first time
  // this version reads an older file, every numbered cat that is sitting unowned joins the queue.
  if (!Array.isArray(given.respawn)) {
    const open = new Set([out.listing?.photo, ...out.drops.map((d) => d.photo)]);
    out.respawn = Object.keys(out.photos).filter((f) => !out.ownership[f] && !open.has(f)).sort((a, b) => out.photos[a].id - out.photos[b].id);
  }
  if (!out.settings || typeof out.settings !== "object" || Array.isArray(out.settings)) out.settings = {};
  out.paused = out.paused === true;
  if (!Number.isInteger(out.nextId) || out.nextId < 1) out.nextId = 1;
  // Phase-1 leftovers (old file format) are tolerated
  delete out.currentListing;
  return out;
}

// One-time rework of a version-1 file: everything people have made is scaled to the new prices
function migrate(m) {
  if ((m.economy || 1) >= ECONOMY_VERSION) return;
  const clamp = (v) => Math.min(SETTINGS.MAX_VALUE, Math.max(SETTINGS.MIN_VALUE, v));
  for (const u of Object.values(m.users)) { u.coins = Math.round((Number(u.coins) || 0) * ECONOMY_SCALE); delete u.frac; }
  for (const p of Object.values(m.photos)) p.value = clamp(Math.round((Number(p.value) || 0) * ECONOMY_SCALE));
  for (const sale of Object.values(m.forSale)) sale.price = Math.round((Number(sale.price) || 0) * ECONOMY_SCALE);
  for (const k of ["START_COINS", "DAILY_COINS", "SLOT_COST"]) if (typeof m.settings[k] === "number") m.settings[k] *= ECONOMY_SCALE;
  delete m.settings.DIVIDEND_RATE;
  m.economy = ECONOMY_VERSION;
  adminNote(m, "Economy rework applied: coins, cat values and prices x10, income paid every minute and 30x faster");
}

// Cats pay their owners continuously. Nothing runs every minute: whenever the market is read,
// everyone is paid for the time since they were last paid. Whole coins go to the wallet and the
// leftover fraction is carried (u.frac), so no coin is ever lost or paid twice.
function accrue(m, now) {
  const S = cfg(m);
  const stamp = new Date(now).toISOString();
  const jailEnd = (file) => { const t = m.jailed[file] ? Date.parse(m.jailed[file]) : NaN; return Number.isFinite(t) ? t : null; };
  const byOwner = {};
  if (!m.paused) {
    for (const [file, owner] of Object.entries(m.ownership)) {
      if (m.photos[file]) (byOwner[owner] ||= []).push(file);
    }
  }
  for (const [uid, u] of Object.entries(m.users)) {
    const last = u.incomeAt ? Date.parse(u.incomeAt) : NaN;
    if (!Number.isFinite(last)) { u.incomeAt = stamp; continue; }
    const elapsed = now - last;
    if (elapsed <= 0) continue;                               // clock moved backwards: wait until it catches up, never pay twice
    let earned = 0;                                           // paused markets pay nothing
    const yarnEnd = u.yarnUntil ? Date.parse(u.yarnUntil) : NaN;
    const coll = 1 + collectionBonus(m, uid);
    for (const file of byOwner[uid] || []) {
      const end = jailEnd(file);
      const from = end === null ? last : Math.max(last, end);          // a jailed cat earns nothing until it's released
      if (from >= now) continue;
      const rate = baseRate(m, file, S);
      const boosted = (until) => (Number.isFinite(until) ? Math.max(0, Math.min(now, until) - from) : 0);
      const treatEnd = m.treats[file] ? Date.parse(m.treats[file]) : NaN;
      earned += (rate * ((now - from) + treatBoost(m, file) * boosted(treatEnd) + SHOP.yarn.boost * boosted(yarnEnd))) / HOUR;
    }
    if (earned > 0) earned = softcap(m, (earned * coll * HOUR) / elapsed) * elapsed / HOUR;   // 🧩 collection bonus, then 📉 the slowdown
    if (earned > 0) {
      const total = (u.frac || 0) + earned;
      const whole = Math.floor(total);
      u.coins += whole;
      u.earned = (u.earned || 0) + whole;   // everything their cats have paid them (for /mycats and the hourly payday post)
      u.frac = total - whole;
    }
    u.incomeAt = stamp;
  }
  // treats that have run out are forgotten
  for (const [file, t] of Object.entries(m.treats)) if (!(Date.parse(t) > now) || !m.photos[file]) delete m.treats[file];
  // sentences that have run out (or belong to a cat that is gone) are forgotten
  for (const file of Object.keys(m.jailed)) {
    const end = jailEnd(file);
    if (end === null || end <= now || !m.ownership[file] || !m.photos[file]) delete m.jailed[file];
  }
}

// Turns a failed GitHub answer into a reason people can understand (shown in Discord, the
// admin panel and the cron-job.org log instead of a vague "busy").
async function ghMessage(res) {
  try { const t = await res.text(); try { return String(JSON.parse(t).message || ""); } catch (e) { return t.slice(0, 200); } } catch (e) { return ""; }
}
export function ghProblem(status, headers, msg = "", what = "reach the market") {
  const h = (k) => { try { return headers?.get?.(k) ?? null; } catch (e) { return null; } };
  const mins = (ms) => Math.max(1, Math.ceil(ms / 60000));
  if ((status === 403 || status === 429) && (h("x-ratelimit-remaining") === "0" || /rate limit/i.test(msg))) {
    const retry = Number(h("retry-after")) * 1000;
    const reset = Number(h("x-ratelimit-reset")) * 1000;
    const wait = retry > 0 ? retry : reset > Date.now() ? reset - Date.now() : 60000;
    return {
      permanent: true, rateLimited: true,
      reason: /secondary/i.test(msg)
        ? `GitHub says the bot is saving too fast. It should work again in about ${mins(wait)} min.`
        : `the bot used up its GitHub limit for this hour. It resets in about ${mins(wait)} min.`,
    };
  }
  if (status === 401) return { permanent: true, reason: "GitHub rejected the bot's key (GITHUB_TOKEN in Vercel may have expired)." };
  if (status === 403 || status === 404) return { permanent: true, reason: `GitHub refused to let the bot ${what} (error ${status}${msg ? `: ${msg}` : ""}). Its key may have lost access to the Cat-bot repo.` };
  if (status >= 500) return { permanent: false, reason: `GitHub is having problems right now (error ${status}).` };
  return { permanent: true, reason: `GitHub said no (error ${status}${msg ? `: ${msg}` : ""}).` };
}
const netProblem = (e) => (/timeout|abort/i.test(`${e?.name} ${e?.message}`) ? "GitHub took too long to answer." : "the bot couldn't reach GitHub.");

export async function readMarket() {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    let res;
    try {
      res = await fetch(`${GH}/repos/${OWNER}/${REPO}/contents/market.json`, {
        headers: ghHeaders(),
        signal: AbortSignal.timeout(8000),
      });
    } catch (e) {
      lastErr = new Error(`The market couldn't load: ${netProblem(e)}`);
      await sleep(300 * attempt);
      continue;
    }
    if (res.status === 404) return { market: freshMarket(), sha: null };
    if (!res.ok) {
      const p = ghProblem(res.status, res.headers, await ghMessage(res), "load the market");
      lastErr = Object.assign(new Error(`The market couldn't load: ${p.reason}`), { permanent: p.permanent });
      console.error(`GitHub read failed (${res.status}):`, p.reason);
      if (p.permanent) throw lastErr;
      await sleep(300 * attempt);
      continue;
    }
    const data = await res.json();
    // Never start from an empty market because the file couldn't be read: the next save would wipe everyone.
    const parsed = parseMarket(await fileText(data, "load the market"));
    const market = normalize(parsed);
    migrate(market);
    accrue(market, clock());
    return { market, sha: data.sha };
  }
  throw lastErr;
}

// The text of a file from GitHub's contents API. Past 1 MB GitHub leaves "content" empty, so the text is
// fetched by its sha instead (the exact same version, so a save based on that sha stays safe).
async function fileText(data, what) {
  if (data?.content && data.encoding !== "none") return Buffer.from(data.content, "base64").toString("utf-8");
  if (!data?.sha) throw Object.assign(new Error(`The market couldn't load: GitHub sent an empty answer.`), { permanent: true });
  let res;
  try { res = await fetch(`${GH}/repos/${OWNER}/${REPO}/git/blobs/${data.sha}`, { headers: ghHeaders(), signal: AbortSignal.timeout(15000) }); }
  catch (e) { throw new Error(`The market couldn't load: ${netProblem(e)}`); }
  if (!res.ok) throw Object.assign(new Error(`The market couldn't load: ${ghProblem(res.status, res.headers, await ghMessage(res), what).reason}`), { permanent: true });
  const blob = await res.json();
  if (!blob?.content) throw Object.assign(new Error("The market couldn't load: GitHub sent an empty file."), { permanent: true });
  return Buffer.from(blob.content, blob.encoding === "utf-8" ? "utf-8" : "base64").toString("utf-8");
}
function parseMarket(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch (e) { parsed = undefined; }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    console.error("market.json is not readable JSON; refusing to continue so nothing gets overwritten");
    throw Object.assign(new Error("The market file couldn't be read, so the bot stopped to keep everyone's cats safe. Tell an admin."), { permanent: true });
  }
  return parsed;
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
    return { ok: false, transient: true, reason: netProblem(e) };   // network hiccup: mutate() will try again
  }
  if (res.ok) return { ok: true };
  const msg = await ghMessage(res);
  if (res.status === 409 || (res.status === 422 && /sha/i.test(msg))) return { ok: false, conflict: true, reason: "lots of saves were happening at the same moment." };
  const p = ghProblem(res.status, res.headers, msg, "save the market");
  console.error(`GitHub write failed (${res.status}):`, p.reason);
  if (p.permanent) throw new Error(`The market couldn't save: ${p.reason}`);
  return { ok: false, transient: true, reason: p.reason };
}

// Reads the market, lets fn change it, saves. If somebody else saved first, starts over
// from the fresh copy. fn returns an object; return { noSave: true, ... } to skip saving.
export async function mutate(fn, message = "Update market", attempts = 7) {
  let reason = "";
  for (let i = 1; i <= attempts; i++) {
    const { market, sha } = await readMarket();
    const out = await fn(market);
    if (!out || out.noSave) return out;
    const w = await writeMarket(market, sha, message);
    if (w.ok) return out;
    reason = w.reason || reason;
    await sleep(80 * i + Math.floor(rng() * 120));
  }
  console.error(`Market save gave up after ${attempts} tries:`, reason);
  throw new Error(`The market couldn't save right now: ${reason || "it kept getting interrupted."} Try again in a moment.`);
}

export async function listImages() {
  let res;
  try { res = await fetch(`${GH}/repos/${OWNER}/${REPO}/contents/`, { headers: ghHeaders(), signal: AbortSignal.timeout(8000) }); }
  catch (e) { throw new Error(`Couldn't list the cat photos: ${netProblem(e)}`); }
  if (!res.ok) throw new Error(`Couldn't list the cat photos: ${ghProblem(res.status, res.headers, await ghMessage(res), "list the photos").reason}`);
  const files = await res.json();
  return files.filter((f) => f.type !== "dir" && /\.(jpe?g|png|gif)$/i.test(f.name)).map((f) => f.name);
}

// A cat is keyed by its photo's file name; editions (copies) add "#e2", "#e3"... to it
const EDITION_RE = /#e(\d+)$/;
export const baseFile = (key) => String(key).replace(EDITION_RE, "");
export const editionOf = (key) => { const x = String(key).match(EDITION_RE); return x ? Number(x[1]) : 1; };

export function photoUrl(file) {
  return `https://raw.githubusercontent.com/${OWNER}/${REPO}/main/${encodeURIComponent(baseFile(file))}`;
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
  deleteMessage: (channelId, messageId) => discordCall(`/channels/${channelId}/messages/${messageId}`, { method: "DELETE", bot: true }),
  editOriginal: (appId, token, body) => discordCall(`/webhooks/${appId}/${token}/messages/@original`, { method: "PATCH", body }),
  followup: (appId, token, body) => discordCall(`/webhooks/${appId}/${token}`, { body }),
  put: (path, body) => discordCall(path, { method: "PUT", body, bot: true }),
  get: (path) => discordCall(path, { method: "GET", bot: true }),
  patch: (path, body) => discordCall(path, { method: "PATCH", body, bot: true }),
  post: (path, body) => discordCall(path, { method: "POST", body, bot: true }),
  del: (path) => discordCall(path, { method: "DELETE", bot: true }),
};

// =====================================================================
// Rules
// =====================================================================
export const coins = (n) => Math.round(n).toLocaleString("en-US");

// The numbers in force right now: the defaults above, plus anything changed in the admin panel
// 📉 Economy version A: from Season 3 (after End season) these replace the defaults above.
// At the old numbers the cats sold out within a week and coins piled up with nothing to buy.
// Anything changed in the admin panel still wins over these.
export const SEASON3_DEFAULTS = { DIVIDEND_RATE: 0.03, MAX_EDITIONS: 15, VALUE_PULL: 0.03 };
export function cfg(m) {
  const o = (m && m.settings) || {};
  const out = { ...SETTINGS, ...(((m && m.season && m.season.number) || 1) >= 3 ? SEASON3_DEFAULTS : {}) };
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
  if (photo.tier === ULTRA.name) return ULTRA;
  if (photo.tier === GODLY.name) return GODLY;
  return TIERS.find((t) => t.name === photo.tier) || TIERS[0];
}

export function rollTier(m) {
  if (rng() < cfg(m).GOLDEN_CHANCE) return GOLDEN;
  let r = rng() * TIERS.reduce((s, t) => s + t.weight, 0);
  for (const t of TIERS) { r -= t.weight; if (r < 0) return t; }
  return TIERS[0];
}

// The date and hour in Detroit (the server's time zone), for the December event
export function localParts(now = clock()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", hourCycle: "h23" })
    .formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour) % 24 };
}
export function holidayOn(m, now = clock()) {
  if (cfg(m).HOLIDAY_EVENT !== 1) return false;
  const d = localParts(now);
  return d.month === 12 && d.day <= 25;
}

function pushLog(m, text) {
  const t = new Date(clock()).toISOString();
  m.log.unshift({ t, text });
  m.log = m.log.slice(0, SETTINGS.LOG_SIZE);
  // 🔍 each player's own recent activity (for the admin panel's player lookup)
  for (const u of Object.values(m.users)) {
    if (u.name && text.startsWith(u.name + " ")) { u.recent = [{ t, text }, ...(u.recent || [])].slice(0, 25); break; }
  }
}

// Admin actions are noted here (kept apart from the public activity feed)
function adminNote(m, text) {
  m.adminLog.unshift({ t: new Date(clock()).toISOString(), text });
  m.adminLog = m.adminLog.slice(0, 50);
}

export function displayName(user) {
  return user?.global_name || user?.username || "someone";
}

let newPlayerJoined = false;
export function ensureUser(m, id, name) {
  if (!m.users[id]) {
    m.users[id] = { name: name || m.hall?.[id]?.name || "someone", coins: cfg(m).START_COINS, lastDaily: null, incomeAt: new Date(clock()).toISOString() };
    const kept = m.hall?.[id]?.badges;   // badges survive a season reset
    if (kept && Object.keys(kept).length) m.users[id].badges = { ...kept };
    if (name && cfg(m).STARTER_CAT === 1) { m.users[id].starter = "pending"; newPlayerJoined = true; }   // a real player, not an admin edit
  }
  if (name) m.users[id].name = name;
  return m.users[id];
}
// true once after a new player showed up (the bot then delivers their starter cat straight away)
export function takeNewPlayerFlag() { const x = newPlayerJoined; newPlayerJoined = false; return x; }

// Gives a photo its Cat # and rarity the first time it is listed or claimed
export function ensurePhoto(m, file) {
  if (!m.photos[file]) {
    const tier = rollTier(m);
    m.photos[file] = {
      id: m.nextId++,
      tier: tier.name,
      value: Math.round(tier.min + rng() * (tier.max - tier.min)),
    };
    if (editionOf(file) > 1) m.photos[file].edition = editionOf(file);
    if (holidayOn(m) && rng() < cfg(m).HOLIDAY_CHANCE) m.photos[file].holiday = localParts().year;
  }
  return m.photos[file];
}

// The next copy of a photo to list when every cat is owned: the photo with the fewest copies so far
// (picked at random among ties), as long as it has fewer than MAX_EDITIONS. null when none is left.
export function nextEdition(m, originals) {
  const max = cfg(m).MAX_EDITIONS;
  if (!(max > 1)) return null;
  const counts = {};
  for (const k of Object.keys(m.photos)) { const b = baseFile(k); counts[b] = Math.max(counts[b] || 0, editionOf(k)); }
  const ok = originals.filter((f) => m.photos[f] && (counts[f] || 1) < max);
  if (!ok.length) return null;
  const least = Math.min(...ok.map((f) => counts[f] || 1));
  const pick = ok.filter((f) => (counts[f] || 1) === least);
  const base = pick[Math.floor(rng() * pick.length)];
  return `${base}#e${(counts[base] || 1) + 1}`;
}

export function findByNumber(m, id) {
  for (const [file, p] of Object.entries(m.photos)) if (p.id === Number(id)) return file;
  return null;
}

export const ownedBy = (m, uid) => Object.entries(m.ownership).filter(([, o]) => o === uid).map(([f]) => f);
export const label = (m, file) => {
  const p = m.photos[file];
  return `${tierOf(p).emoji} **Cat #${p.id}**${p.edition > 1 ? ` _(Ed. ${p.edition})_` : ""}${p.holiday ? " 🎄" : ""}${p.newYear ? " 🎆" : ""}`;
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

// Cat jail: a locked-up cat earns nothing and can't be sold, swapped, petted or stolen until it is let out
export function jailLeft(m, file, now = clock()) {
  const t = m.jailed?.[file] ? Date.parse(m.jailed[file]) : NaN;
  return Number.isFinite(t) && t > now ? t - now : 0;
}
export const isJailed = (m, file, now = clock()) => jailLeft(m, file, now) > 0;

export function waitText(ms) {
  const mins = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(mins / 60), r = mins % 60;
  return h > 0 ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
}

// 🐟 What a treat adds to one cat (less, or nothing, on Ultras and Godlies if the admin set it that way)
export const treatBoost = (m, file) => (isTop(m.photos[file]?.tier) ? cfg(m).TREAT_TOP_BOOST : SHOP.treat.boost);
// What one cat pays its owner per hour (it is paid out a little every minute)
// A cat's hourly pay before short boosts: value x income share x rarity x its cozy beds
function baseRate(m, file, S = cfg(m)) {
  const p = m.photos[file];
  if (!p) return 0;
  return p.value * S.DIVIDEND_RATE * (S.TIER_INCOME[p.tier] ?? 1) * (1 + SHOP.bed.boost * (p.beds || 0));
}
// ...and right now, with any treat or yarn ball running
function incomeExact(m, file, now = clock()) {
  if (!m.photos[file] || isJailed(m, file, now)) return 0;
  const owner = m.users[m.ownership[file]];
  const treat = m.treats?.[file] && Date.parse(m.treats[file]) > now ? treatBoost(m, file) : 0;
  const yarn = owner?.yarnUntil && Date.parse(owner.yarnUntil) > now ? SHOP.yarn.boost : 0;
  return baseRate(m, file) * (1 + treat + yarn);
}
export const incomeOf = (m, file) => Math.round(incomeExact(m, file));
export const incomePerHour = (m, uid) => Math.round(softcap(m, ownedBy(m, uid).reduce((sum, f) => sum + incomeExact(m, f), 0) * (1 + collectionBonus(m, uid))));

// The Season 3 changes (slowdown, collections, quests, and the stress-test fixes for /buy, double-clicks and
// starter cats) start with Season 3, not in the middle of Season 2
export const SEASON3 = 3;
export const s3On = (m) => (m.season?.number || 1) >= SEASON3;

// 📉 The income slowdown: everything up to the line counts fully, above it only partly
export function softcap(m, perHour) {
  const S = cfg(m);
  if (!s3On(m) || !(S.INCOME_SOFTCAP > 0) || perHour <= S.INCOME_SOFTCAP) return perHour;
  return S.INCOME_SOFTCAP + (perHour - S.INCOME_SOFTCAP) * S.INCOME_SOFTCAP_RATE;
}

// 🧩 Collections: own the right mix of cats and ALL your cats earn a bit more, for as long as you keep the set
const TIER_ORDER = ["Common", "Uncommon", "Rare", "Legendary", "Golden", "Ultra", "Godly"];
export const COLLECTIONS = [
  { id: "rainbow", emoji: "🌈", name: "Rainbow", bonus: 0.05, desc: "One cat of each: Common, Uncommon, Rare, Legendary and Golden",
    progress: (cats) => { const have = new Set(cats.map((p) => p.tier)); const need = TIER_ORDER.slice(0, 5); return [need.filter((t) => have.has(t)).length, need.length]; } },
  { id: "sevens", emoji: "🎰", name: "Lucky Sevens", bonus: 0.03, desc: "3 cats whose number ends in 7 (like #7, #47, #127)",
    progress: (cats) => [Math.min(3, cats.filter((p) => p.id % 10 === 7).length), 3] },
  { id: "fullhouse", emoji: "🃏", name: "Full House", bonus: 0.03, desc: "3 cats of one rarity and 2 of another",
    progress: (cats) => { const n = {}; for (const p of cats) n[p.tier] = (n[p.tier] || 0) + 1; const c = Object.values(n).sort((a, b) => b - a); return [Math.min(3, c[0] || 0) + Math.min(2, c[1] || 0), 5]; } },
  { id: "twins", emoji: "👯", name: "Twins", bonus: 0.02, desc: "Two cats with back-to-back numbers (like #40 and #41)",
    progress: (cats) => { const ids = new Set(cats.map((p) => p.id)); return [cats.some((p) => ids.has(p.id + 1)) ? 2 : Math.min(1, cats.length), 2]; } },
  { id: "century", emoji: "💯", name: "Century", bonus: 0.02, desc: "A cat whose number is a round hundred (#100, #200, #300...)",
    progress: (cats) => [cats.some((p) => p.id > 0 && p.id % 100 === 0) ? 1 : 0, 1] },
  { id: "originals", emoji: "🥇", name: "The Originals", bonus: 0.02, desc: "A cat from #1 to #10",
    progress: (cats) => [cats.some((p) => p.id >= 1 && p.id <= 10) ? 1 : 0, 1] },
];
export function collectionsOf(m, uid) {
  const cats = ownedBy(m, uid).map((f) => m.photos[f]).filter(Boolean);
  return COLLECTIONS.map((c) => { const [have, need] = c.progress(cats); return { ...c, have, need, done: have >= need }; });
}
export function collectionBonus(m, uid) {
  if (!s3On(m) || !cfg(m).COLLECTIONS_ON) return 0;
  return collectionsOf(m, uid).reduce((t, c) => t + (c.done ? c.bonus : 0), 0);
}
export function collectionsView(m, user) {
  const list = collectionsOf(m, user.id);
  const on = cfg(m).COLLECTIONS_ON && s3On(m);
  const total = list.reduce((t, c) => t + (c.done ? c.bonus : 0), 0);
  if (!s3On(m)) return { ok: true, noSave: true, message: `🧩 **Collections start with Season ${SEASON3}!** Here's what you'd have right now:\n${list.map((c) => `${c.done ? "✅" : "⬜"} ${c.emoji} **${c.name}** (+${Math.round(c.bonus * 100)}% income): ${c.desc}${c.done ? "" : ` · ${c.have}/${c.need}`}`).join("\n")}` };
  const lines = list.map((c) => `${c.done ? "✅" : "⬜"} ${c.emoji} **${c.name}** (+${Math.round(c.bonus * 100)}% income): ${c.desc}${c.done ? "" : ` · ${c.have}/${c.need}`}`);
  return { ok: true, noSave: true, message: `🧩 **Your collections**${on ? ` · bonus now: **+${Math.round(total * 100)}%** on all your cats` : " (switched off right now)"}\n${lines.join("\n")}\n_Keep the cats and you keep the bonus. Trade or sell one away and the set breaks._` };
}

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
  m.acquired[file] = new Date(clock()).toISOString();
  delete m.forSale[file];
  delete m.jailed[file];
}

function releaseToPool(m, file) {
  delete m.ownership[file];
  delete m.acquired[file];
  delete m.forSale[file];
  delete m.jailed[file];
  delete m.petAt[file];
}

// A cat that went back to the pool comes back to the market soon (see runTick).
// 💎 Ultras never do: an Ultra that leaves its owner is retired for good (they only come from an
// admin spawn with the Ultra code, or from fusing Goldens). Returns true if the cat was retired.
function queueRespawn(m, file) {
  if (isTop(m.photos[file]?.tier)) { retireCat(m, file); return true; }
  if (m.photos[file] && !m.respawn.includes(file)) m.respawn.push(file);
  return false;
}
function retireCat(m, file) {
  releaseToPool(m, file);
  delete m.treats[file];
  delete m.photos[file];
  m.respawn = m.respawn.filter((x) => x !== file);
}

// A trade's cats on one side (old offers held one cat, new ones a list)
export const catList = (x) => (x ? (Array.isArray(x) ? x : [x]) : []);
// "12, 15 #40" -> [12, 15, 40]
export function parseNums(v) {
  if (v === undefined || v === null || v === "") return [];
  const list = typeof v === "number" ? [v] : String(v).split(/[^0-9]+/).filter(Boolean).map(Number);
  return [...new Set(list.filter((n) => Number.isInteger(n) && n > 0))];
}
// Offers that involve a cat stop being valid when that cat is stolen, jailed or moved by an admin
function cancelSwapsFor(m, file) {
  for (const [id, s] of Object.entries(m.swaps)) if (catList(s.give).includes(file) || catList(s.want).includes(file)) delete m.swaps[id];
}

const fail = (message) => ({ noSave: true, ok: false, message });

// What a listing message says once its cat has an owner (the Claim button is removed)
export function claimedBody(m, file, owner) {
  const p = m.photos[file];
  const what = p ? ` ${tierOf(p).emoji} **Cat #${p.id}** (${tierOf(p).name}) is worth about **${coins(p.value)} coins**.` : "";
  return { content: `✅ **Claimed by <@${owner}>!**${what}\n${photoUrl(file)}`, components: [], allowed_mentions: { parse: [] } };
}

// 😈 the open troll drop for this photo, if there is one
export const trollOf = (m, file) => (m.ownership[file] ? null : m.drops.find((d) => d.photo === file && d.troll) || null);

export function claim(m, user, file) {
  if (m.paused) return fail(PAUSED_MSG);
  ensureUser(m, user.id, user.name);
  // an old message whose button is still showing: say so, and give the message its proper ending
  if (m.ownership[file]) return { ...fail("Too late, someone already claimed this one!"), post: claimedBody(m, file, m.ownership[file]) };
  const open = (m.listing && m.listing.photo === file) || m.drops.some((d) => d.photo === file);
  if (!open) return { ...fail("This listing has ended. Watch the market channel for the next cat!"), post: expiredBody(file) };
  const troll = trollOf(m, file);
  const fakeT = troll ? tierByName(troll.fake?.tier) || GOLDEN : null;
  if (troll?.troll === "vanish") {
    m.drops = m.drops.filter((d) => d !== troll);
    pushLog(m, `😈 ${user.name} fell for a troll drop`);
    return { ok: true, troll: "vanish", noPhoto: true, message: `💨 **POOF!** <@${user.id}> reached for the ${fakeT.emoji} **${fakeT.name}** cat... and it vanished into thin air. It was never real. 😈 **TROLLED!**` };
  }
  // 🎄 event drops: each person can only take a few, so one fast clicker can't get them all
  const evDrop = troll ? null : m.drops.find((d) => d.photo === file && d.event);
  const evLimit = evDrop ? ([...EVENTS, ...(m.schedule || [])].find((e) => e.id === evDrop.event)?.perPerson || 0) : 0;
  const evHave = evDrop ? m.eventClaims?.[evDrop.event]?.[user.id] || 0 : 0;
  if (evDrop && evLimit && evHave >= evLimit) return fail(`You already got ${evHave} party cats. Leave some for everyone else! 🎉`);
  const sold = m.photos[file];
  if (sold && sold.bankSoldBy === user.id && clock() - Date.parse(sold.bankSoldAt) < 24 * HOUR) {
    return fail(`You sold Cat #${sold.id} to the bank, so you can't claim it back for 24h. Let someone else have a go!`);
  }
  const p = ensurePhoto(m, file);
  const cap = slotCap(m, user.id);
  if (ownedBy(m, user.id).length >= cap) {
    return fail(`You already own the max of ${cap} cats. Sell or swap one first, or buy more room with \`/slots\`.`);
  }
  const mystery = isMystery(m, file);
  if (mystery) setTier(m, file, rollTier(m));   // ❓ the rarity is only decided now
  transfer(m, file, user.id);
  if (evDrop) { m.eventClaims ||= {}; (m.eventClaims[evDrop.event] ||= {})[user.id] = evHave + 1; }
  if (m.users[user.id]) bump(m.users[user.id], "claims");
  if (m.listing && m.listing.photo === file) m.listing = null;
  m.drops = m.drops.filter((d) => d.photo !== file);
  pushLog(m, `${user.name} claimed Cat #${p.id}${mystery ? ` (mystery: ${p.tier})` : ""}${troll ? " (troll drop 😈)" : ""}`);
  if (troll) {
    return { ok: true, troll: "common", message: `✅ **Claimed by <@${user.id}>!** ${fakeT.emoji} **${fakeT.name}**... wait a second. 😈 **GOTCHA!** It was never ${aOrAn(fakeT.name)} ${fakeT.name}, just ⚪ **Cat #${p.id}**, a plain **Common** worth about **${coins(p.value)} coins**.` };
  }
  if (mystery) {
    const big = p.tier === "Golden" ? " ✨✨ **IT'S A GOLDEN CAT!** ✨✨" : p.tier === "Legendary" ? " 🟣 **Legendary!**" : "";
    return { ok: true, mystery: true, message: `✅ **Claimed by <@${user.id}>!** ❓➡️ ${tierOf(p).emoji} **Cat #${p.id}** is ${aOrAn(tierOf(p).name)} **${tierOf(p).name}** worth about **${coins(p.value)} coins**!${big}` };
  }
  return { ok: true, message: `✅ **Claimed by <@${user.id}>!** ${tierOf(p).emoji} **Cat #${p.id}** (${tierOf(p).name}) is worth about **${coins(p.value)} coins**.` };
}

export function daily(m, user, now = clock()) {
  const S = cfg(m);
  const u = ensureUser(m, user.id, user.name);
  if (u.lastDaily) {
    const wait = new Date(u.lastDaily).getTime() + S.DAILY_COOLDOWN_HOURS * HOUR - now;
    if (wait > 0) {
      const h = Math.floor(wait / HOUR), mins = Math.ceil((wait % HOUR) / 60000);
      return { noSave: true, ok: false, message: `You already collected today. Come back in ${h > 0 ? `${h}h ` : ""}${mins}m. You have **${coins(u.coins)} coins**.` };
    }
  }
  const lastAt = u.lastDaily ? Date.parse(u.lastDaily) : NaN;
  u.streak = Number.isFinite(lastAt) && now - lastAt <= S.STREAK_GRACE_HOURS * HOUR ? (u.streak || 1) + 1 : 1;
  const bonus = Math.min(S.STREAK_MAX_BONUS, (u.streak - 1) * S.STREAK_BONUS_PER_DAY);
  const pay = Math.round(S.DAILY_COINS * (1 + bonus));
  u.coins += pay;
  u.lastDaily = new Date(now).toISOString();
  u.bestStreak = Math.max(u.bestStreak || 0, u.streak);
  bump(u, "dailies");
  const streakLine = u.streak > 1 ? `\n🔥 **${u.streak}-day streak!** +${Math.round(bonus * 100)}% bonus. Come back within ${S.STREAK_GRACE_HOURS}h to keep it going.` : `\n🔥 Streak started! Come back tomorrow (within ${S.STREAK_GRACE_HOURS}h) for a bonus.`;
  return { ok: true, message: `💰 +${pay} coins! You now have **${coins(u.coins)} coins**.${streakLine}` };
}

export function sell(m, user, num, price, now = clock()) {
  if (m.paused) return fail(PAUSED_MSG);
  const S = cfg(m);
  const u = ensureUser(m, user.id, user.name);
  const file = findByNumber(m, num);
  if (!file || m.ownership[file] !== user.id) return fail(`You don't own Cat #${num}.`);
  const p = m.photos[file];
  if (isJailed(m, file, now)) return fail(`Cat #${num} is in cat jail for another ${waitText(jailLeft(m, file, now))}. It can't be sold until it's out.`);

  if (price === undefined || price === null) {
    const held = now - new Date(m.acquired[file] || 0).getTime();
    if (held < S.BANK_HOLD_HOURS * HOUR) {
      const left = Math.ceil((S.BANK_HOLD_HOURS * HOUR - held) / HOUR);
      return fail(`The bank only buys cats you've owned for ${S.BANK_HOLD_HOURS}h. Try again in about ${left}h, or set a price: \`/sell cat:${num} price:...\`.`);
    }
    const pay = Math.floor(p.value * S.BANK_SELL_RATE);
    const lbl = label(m, file);
    u.coins += pay;
    releaseToPool(m, file);
    p.bankSoldBy = user.id;                      // the seller can't just claim it straight back
    p.bankSoldAt = new Date(now).toISOString();
    const retired = queueRespawn(m, file);
    pushLog(m, `${user.name} sold Cat #${p.id} to the bank${retired ? ` (${p.tier}, retired)` : ""}`);
    return { ok: true, message: `🏦 <@${user.id}> sold ${lbl} to the bank for **${coins(pay)} coins**. ${retired ? `${p.tier === "Godly" ? "Godlies" : "Ultras"} never go back on the market, so this one is retired for good. ${tierOf(p).emoji}` : "It'll be back in the market soon for someone else to claim."}` };
  }

  if (!Number.isInteger(price) || price < 1 || price > S.MAX_PRICE) return fail(price > S.MAX_PRICE ? "That price is too big for the bot to count." : "Pick a price of at least 1 coin (a whole number).");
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

// expectedPrice: the price the buyer agreed to on the confirm button. If the seller changed it since, nothing is bought.
export function buy(m, user, num, expectedPrice) {
  if (m.paused) return fail(PAUSED_MSG);
  const u = ensureUser(m, user.id, user.name);
  const file = findByNumber(m, num);
  const sale = file && m.forSale[file];
  if (!sale || !m.ownership[file]) return fail(`Cat #${num} isn't for sale.`);
  if (m.ownership[file] !== sale.seller) { delete m.forSale[file]; return fail(`Cat #${num} isn't for sale anymore.`); }
  if (sale.seller === user.id) return fail("That's your own cat! Use `/unsell` to take it off the market.");
  if (expectedPrice !== undefined && Number(expectedPrice) !== sale.price) return fail(`The seller changed the price of Cat #${num} to **${coins(sale.price)} coins**, so nothing was bought. Run \`/buy cat:${num}\` again if you still want it.`);
  const cap = slotCap(m, user.id);
  if (ownedBy(m, user.id).length >= cap) return fail(`You already own the max of ${cap} cats. Buy more room with \`/slots\`.`);
  if (u.coins < sale.price) return fail(`You need **${coins(sale.price)} coins** but only have **${coins(u.coins)}**.`);
  const seller = ensureUser(m, sale.seller);
  u.coins -= sale.price;
  seller.coins += sale.price;
  bump(u, "trades"); bump(seller, "trades");
  transfer(m, file, user.id);
  pushLog(m, `${user.name} bought Cat #${m.photos[file].id} from ${seller.name} for ${coins(sale.price)}`);
  return { ok: true, message: `🤝 <@${user.id}> bought ${label(m, file)} from <@${sale.seller}> for **${coins(sale.price)} coins**.` };
}

// What /buy shows first: the cat, the price and a button that buys at exactly that price
export function buyConfirm(m, user, num) {
  const file = findByNumber(m, num);
  const sale = file && m.forSale[file];
  if (!sale || m.ownership[file] !== sale.seller) return fail(`Cat #${num} isn't for sale.`);
  if (sale.seller === user.id) return fail("That's your own cat! Use `/unsell` to take it off the market.");
  const p = m.photos[file];
  const wallet = m.users[user.id] ? m.users[user.id].coins : cfg(m).START_COINS;
  return {
    ok: true, noSave: true,
    body: {
      content: `🏷️ Buy ${label(m, file)} (${tierOf(p).name}, worth about ${coins(p.value)}) from <@${sale.seller}> for **${coins(sale.price)} coins**?\n💰 You have **${coins(wallet)} coins**. If the seller changes the price before you press the button, nothing is bought.`,
      components: [{ type: 1, components: [{ type: 2, style: 3, label: `Buy for ${coins(sale.price)} coins`.slice(0, 80), emoji: { name: "🤝" }, custom_id: `buy:${p.id}:${sale.price}:${user.id}` }] }],
      allowed_mentions: { parse: [] },
    },
  };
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

export function proposeSwap(m, user, giveNum, wantNum, now = clock()) {
  if (m.paused) return fail(PAUSED_MSG);
  const S = cfg(m);
  ensureUser(m, user.id, user.name);
  const give = findByNumber(m, giveNum);
  const want = findByNumber(m, wantNum);
  if (!give || m.ownership[give] !== user.id) return fail(`You don't own Cat #${giveNum}.`);
  if (!want || !m.ownership[want]) return fail(`Nobody owns Cat #${wantNum} yet. You can't swap for it.`);
  const to = m.ownership[want];
  if (to === user.id) return fail("You already own that cat!");
  if (isJailed(m, give, now)) return fail(`Cat #${giveNum} is in cat jail, so it can't be swapped right now.`);
  if (isJailed(m, want, now)) return fail(`Cat #${wantNum} is in cat jail, so it can't be swapped right now.`);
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

// /trade: any number of cats (up to 10 a side) and/or coins, e.g. "my #12 + #15 + 5,000 for your #40".
// Nothing moves until the other player presses Accept; everything is checked again at that moment.
export const TRADE_MAX_CATS = 10;
export function proposeTrade(m, user, { to, give: giveIn, want: wantIn, coins: pay = 0, ask = 0 } = {}, now = clock()) {
  if (m.paused) return fail(PAUSED_MSG);
  const S = cfg(m);
  const u = ensureUser(m, user.id, user.name);
  pay = Number(pay) || 0; ask = Number(ask) || 0;
  const giveNums = parseNums(giveIn), wantNums = parseNums(wantIn);
  if (giveNums.length > TRADE_MAX_CATS || wantNums.length > TRADE_MAX_CATS) return fail(`Up to ${TRADE_MAX_CATS} cats on each side of a trade.`);
  const give = [], want = [];
  for (const n of giveNums) { const f = findByNumber(m, n); if (!f || m.ownership[f] !== user.id) return fail(`You don't own Cat #${n}.`); give.push(f); }
  for (const n of wantNums) { const f = findByNumber(m, n); if (!f || !m.ownership[f]) return fail(`Nobody owns Cat #${n} yet, so you can't trade for it.`); want.push(f); }
  const owners = new Set(want.map((f) => m.ownership[f]));
  if (owners.size > 1) return fail(`Those cats belong to different players. A trade is with one player at a time.`);
  if (want.length && to && !owners.has(to)) return fail(`Cat #${m.photos[want[0]].id} belongs to <@${m.ownership[want[0]]}>, not <@${to}>.`);
  to = want.length ? m.ownership[want[0]] : to;
  if (!to) return fail("Pick who to trade with (`player`), or the cats of theirs you want (`want`).");
  if (to === user.id) return fail("You can't trade with yourself!");
  if (!want.length && !m.users[to] && !ownedBy(m, to).length) return fail(`<@${to}> hasn't played the cat market yet.`);
  for (const [n, x] of [[pay, "coins"], [ask, "ask"]]) if (!Number.isInteger(n) || n < 0 || n > S.MAX_PRICE) return fail(n > S.MAX_PRICE ? `\`${x}\` is too big for the bot to count.` : `\`${x}\` must be a whole number.`);
  if (pay > 0 && ask > 0) return fail("Put coins on one side only: either coins you add, or coins you want from them.");
  if (!give.length && !pay) return fail("Offer something: some of your cats and/or some coins.");
  if (!want.length && !ask) return fail("Ask for something back: some of their cats and/or some coins.");
  if (!give.length && !want.length) return fail("A trade needs at least one cat in it.");
  for (const f of [...give, ...want]) if (isJailed(m, f, now)) return fail(`Cat #${m.photos[f].id} is in cat jail, so it can't be traded right now.`);
  if (pay > u.coins) return fail(`You only have **${coins(u.coins)} coins**, not ${coins(pay)}.`);
  const roomNeeded = want.length - give.length;
  if (roomNeeded > 0 && ownedBy(m, user.id).length + roomNeeded > slotCap(m, user.id)) return fail(`You don't have room for ${roomNeeded} more cat${roomNeeded === 1 ? "" : "s"} (${ownedBy(m, user.id).length}/${slotCap(m, user.id)}). Free some slots or buy more with \`/slots\` first.`);
  const mine = Object.values(m.swaps).filter((x) => x.from === user.id).length;
  if (mine >= S.MAX_PENDING_SWAPS) return fail(`You already have ${S.MAX_PENDING_SWAPS} open offers. Wait for answers first, or cancel one with \`/trades\`.`);
  let id = newSwapId();
  while (m.swaps[id]) id = newSwapId();
  m.swaps[id] = { kind: "trade", from: user.id, to, give, want, pay, ask, at: new Date(now).toISOString() };
  return { ok: true, swapId: id, to, message: tradeText(m, m.swaps[id]) };
}

// The offer, spelled out: who gives what, what it's all worth, and who comes out ahead
function tradeSide(m, cats, c) {
  const lines = cats.map((f) => `• ${label(m, f)} · ~${coins(m.photos[f].value)}`);
  if (c) lines.push(`• 💰 **${coins(c)} coins**`);
  return lines.length ? lines.join("\n") : "• _nothing_";
}
const sideValue = (m, cats, c) => cats.reduce((t, f) => t + (m.photos[f]?.value || 0), 0) + (c || 0);
export function tradeText(m, s, heading = "") {
  const give = catList(s.give), want = catList(s.want);
  const a = sideValue(m, give, s.pay), b = sideValue(m, want, s.ask);
  const diff = Math.abs(a - b), big = Math.max(a, b) || 1;
  const fair = diff / big < 0.1 ? "⚖️ About even." : `⚖️ <@${a > b ? s.to : s.from}> comes out about **${coins(diff)}** ahead.`;
  return (heading || `🤝 **Trade offer** for <@${s.to}> from <@${s.from}>`) +
    `\n\n📤 **<@${s.from}> gives** (~${coins(a)}):\n${tradeSide(m, give, s.pay)}` +
    `\n\n📥 **<@${s.to}> gives** (~${coins(b)}):\n${tradeSide(m, want, s.ask)}` +
    `\n\n${fair}\nOnly <@${s.to}> can accept. <@${s.from}> can cancel. Expires <t:${Math.floor((Date.parse(s.at) + cfg(m).SWAP_EXPIRE_HOURS * HOUR) / 1000)}:R>.`;
}

// 🧩 The trade builder: /trade with just a player opens a private screen to pick cats from menus.
// The picks are kept here (for an hour) until Send.
const DRAFT_MS = HOUR;
export function startTradeDraft(m, user, to, now = clock()) {
  if (m.paused) return fail(PAUSED_MSG);
  ensureUser(m, user.id, user.name);
  if (!to) return fail("Pick who to trade with.");
  if (to === user.id) return fail("You can't trade with yourself!");
  if (!m.users[to] && !ownedBy(m, to).length) return fail(`<@${to}> hasn't played the cat market yet.`);
  m.tradeDrafts ||= {};
  for (const [k, d] of Object.entries(m.tradeDrafts)) if (now - Date.parse(d.at) > DRAFT_MS || d.from === user.id) delete m.tradeDrafts[k];
  let id = newSwapId();
  while (m.tradeDrafts[id]) id = newSwapId();
  m.tradeDrafts[id] = { from: user.id, to, give: [], want: [], pay: 0, ask: 0, at: new Date(now).toISOString() };
  return { ok: true, draftId: id };
}
export function editTradeDraft(m, user, id, field, value, now = clock()) {
  const d = m.tradeDrafts?.[id];
  if (!d || now - Date.parse(d.at) > DRAFT_MS) return { ...fail("This trade screen expired. Run `/trade` again."), gone: true };
  if (d.from !== user.id) return fail("This isn't your trade screen.");
  if (field === "give" || field === "want") d[field] = parseNums(value).slice(0, TRADE_MAX_CATS);
  if (field === "coins") {
    const pay = Math.floor(Number(String(value.pay || "").replace(/[^0-9]/g, "")) || 0), ask = Math.floor(Number(String(value.ask || "").replace(/[^0-9]/g, "")) || 0);
    if (pay && ask) return fail("Put coins on one side only: coins you add, or coins you want.");
    d.pay = pay; d.ask = ask;
  }
  d.at = new Date(now).toISOString();
  return { ok: true };
}
export function sendTradeDraft(m, user, id, now = clock()) {
  const d = m.tradeDrafts?.[id];
  if (!d || now - Date.parse(d.at) > DRAFT_MS) return { ...fail("This trade screen expired. Run `/trade` again."), gone: true };
  if (d.from !== user.id) return fail("This isn't your trade screen.");
  const out = proposeTrade(m, user, { to: d.to, give: d.give, want: d.want, coins: d.pay, ask: d.ask }, now);
  if (out.ok) delete m.tradeDrafts[id];
  return out;
}
export function cancelTradeDraft(m, user, id) {
  if (m.tradeDrafts?.[id]?.from === user.id) delete m.tradeDrafts[id];
  return { ok: true };
}
// What the builder screen shows: the deal so far, two pick-lists and the buttons
export function tradeDraftView(m, id, now = clock()) {
  const d = m.tradeDrafts?.[id];
  if (!d) return { content: "This trade screen expired. Run `/trade` again.", components: [] };
  const opts = (uid, picked) => ownedBy(m, uid).filter((f) => m.photos[f] && !isJailed(m, f, now))
    .sort((a, b) => m.photos[b].value - m.photos[a].value).slice(0, 25)
    .map((f) => { const p = m.photos[f], t = tierOf(p); return { label: `Cat #${p.id} · ${t.name}`.slice(0, 100), description: `worth ~${coins(p.value)}`, value: String(p.id), emoji: { name: t.emoji }, default: picked.includes(p.id) }; });
  const mine = opts(d.from, d.give), theirs = opts(d.to, d.want);
  const nums = (list) => list.map((n) => { const f = findByNumber(m, n); return f ? `${label(m, f)} · ~${coins(m.photos[f].value)}` : `Cat #${n}`; });
  const side = (list, c) => [...nums(list), c ? `💰 **${coins(c)} coins**` : ""].filter(Boolean).map((x) => `• ${x}`).join("\n") || "• _nothing yet_";
  const val = (list, c) => list.reduce((t, n) => t + (m.photos[findByNumber(m, n)]?.value || 0), 0) + (c || 0);
  const a = val(d.give, d.pay), b = val(d.want, d.ask);
  const ready = (d.give.length || d.pay) && (d.want.length || d.ask) && (d.give.length || d.want.length);
  const rows = [];
  if (mine.length) rows.push({ type: 1, components: [{ type: 3, custom_id: `tb:give:${id}`, placeholder: "📤 Pick your cats to give", min_values: 0, max_values: Math.min(TRADE_MAX_CATS, mine.length), options: mine }] });
  if (theirs.length) rows.push({ type: 1, components: [{ type: 3, custom_id: `tb:want:${id}`, placeholder: "📥 Pick their cats you want", min_values: 0, max_values: Math.min(TRADE_MAX_CATS, theirs.length), options: theirs }] });
  rows.push({ type: 1, components: [
    { type: 2, style: 2, label: "Add coins", emoji: { name: "💰" }, custom_id: `tb:coins:${id}` },
    { type: 2, style: 3, label: "Send offer", emoji: { name: "📨" }, custom_id: `tb:send:${id}`, disabled: !ready },
    { type: 2, style: 4, label: "Cancel", custom_id: `tb:cancel:${id}` },
  ] });
  return {
    content: `🤝 **Trade with <@${d.to}>** (only you can see this)\n1️⃣ Pick your cats  2️⃣ Pick theirs  3️⃣ Add coins if you want  4️⃣ **Send offer**\n\n` +
      `📤 **You give** (~${coins(a)}):\n${side(d.give, d.pay)}\n\n📥 **They give** (~${coins(b)}):\n${side(d.want, d.ask)}` +
      (ready ? `\n\n${Math.abs(a - b) / (Math.max(a, b) || 1) < 0.1 ? "⚖️ About even." : a > b ? `⚖️ They'd come out about **${coins(a - b)}** ahead.` : `⚖️ You'd come out about **${coins(b - a)}** ahead.`}` : "") +
      (ownedBy(m, d.from).length > 25 || ownedBy(m, d.to).length > 25 ? "\n_Only the 25 most valuable cats fit in each list. For others, use `/trade give: want:` with the numbers._" : "") +
      (!theirs.length ? `\n_<@${d.to}> has no cats right now, so you can only ask for coins._` : ""),
    components: rows,
    allowed_mentions: { parse: [] },
  };
}

// /trades: your open offers, sent and received
export function myTrades(m, uid, now = clock()) {
  const S = cfg(m);
  const open = Object.entries(m.swaps).filter(([, x]) => (x.from === uid || x.to === uid) && now - Date.parse(x.at) <= S.SWAP_EXPIRE_HOURS * HOUR);
  const short = (cats, c) => [...catList(cats).map((f) => `#${m.photos[f]?.id ?? "?"}`), c ? `${coins(c)} coins` : ""].filter(Boolean).join(" + ") || "nothing";
  return open.map(([id, x]) => ({ id, sent: x.from === uid, other: x.from === uid ? x.to : x.from, text: `${short(x.give, x.pay)} ⇄ ${short(x.want, x.ask)}` }));
}

export function answerSwap(m, user, swapId, accept, now = clock()) {
  const s = m.swaps[swapId];
  if (!s) return { noSave: true, ok: false, gone: true, message: "This offer is no longer available." };
  const word = s.kind === "trade" ? "trade" : "swap";
  if (user.id !== s.to && user.id !== s.from) return fail("This offer isn't for you.");
  if (!accept) {
    delete m.swaps[swapId];
    return { ok: true, done: true, message: user.id === s.from ? `❌ <@${s.from}> cancelled their ${word} offer.` : `❌ <@${s.to}> declined the ${word} offer from <@${s.from}>.` };
  }
  if (user.id !== s.to) return fail("Only the person being asked can accept.");
  if (m.paused) return fail(PAUSED_MSG);
  if (now - new Date(s.at).getTime() > cfg(m).SWAP_EXPIRE_HOURS * HOUR) {
    delete m.swaps[swapId];
    return { ok: true, done: true, message: `⌛ This ${word} offer expired.` };
  }
  const giveL = catList(s.give), wantL = catList(s.want);
  if (giveL.some((f) => m.ownership[f] !== s.from) || wantL.some((f) => m.ownership[f] !== s.to)) {
    delete m.swaps[swapId];
    return { ok: true, done: true, message: "❌ This offer is no longer valid, one of the cats changed hands." };
  }
  if ([...giveL, ...wantL].some((f) => isJailed(m, f, now))) return fail(`One of those cats is in cat jail, so the ${word} can't happen right now.`);
  const from = ensureUser(m, s.from), to = ensureUser(m, s.to, user.name);
  const pay = s.pay || 0, ask = s.ask || 0;
  if (from.coins < pay) return fail(`<@${s.from}> doesn't have the ${coins(pay)} coins for this trade anymore.`);
  if (to.coins < ask) return fail(`This trade needs **${coins(ask)} coins** from you, but you have **${coins(to.coins)}**.`);
  const toNeeds = giveL.length - wantL.length, fromNeeds = wantL.length - giveL.length;
  if (toNeeds > 0 && ownedBy(m, s.to).length + toNeeds > slotCap(m, s.to)) return fail(`You don't have room for ${toNeeds} more cat${toNeeds === 1 ? "" : "s"} (${ownedBy(m, s.to).length}/${slotCap(m, s.to)}). Free some slots or buy more with \`/slots\` first.`);
  if (fromNeeds > 0 && ownedBy(m, s.from).length + fromNeeds > slotCap(m, s.from)) return fail(`<@${s.from}> doesn't have room for those cats right now.`);
  for (const f of giveL) { transfer(m, f, s.to); cancelSwapsFor(m, f); }
  for (const f of wantL) { transfer(m, f, s.from); cancelSwapsFor(m, f); }
  from.coins += ask - pay;
  to.coins += pay - ask;
  bump(from, "trades"); bump(to, "trades");
  delete m.swaps[swapId];
  if (word === "swap" && giveL.length === 1 && wantL.length === 1) {
    pushLog(m, `${from.name || "someone"} swapped Cat #${m.photos[giveL[0]].id} for Cat #${m.photos[wantL[0]].id} with ${to.name || "someone"}`);
    return { ok: true, done: true, message: `🎉 **Swap complete!** <@${s.from}> now has ${label(m, wantL[0])} and <@${s.to}> now has ${label(m, giveL[0])}.` };
  }
  const got = (cats, c) => [...cats.map((f) => label(m, f)), c ? `**${coins(c)} coins**` : ""].filter(Boolean).join(" + ") || "nothing";
  const nums = (cats) => cats.map((f) => `#${m.photos[f].id}`).join(", ");
  pushLog(m, `${from.name || "someone"} and ${to.name || "someone"} traded${giveL.length ? ` ${nums(giveL)}` : ""}${wantL.length ? ` / ${nums(wantL)}` : ""}${pay || ask ? ` (+${coins(pay || ask)} coins)` : ""}`);
  return { ok: true, done: true, message: `🎉 **Trade complete!**\n<@${s.from}> got ${got(wantL, ask)}\n<@${s.to}> got ${got(giveL, pay)}` };
}

// =====================================================================
// /pet: a small bonus for giving a cat some love. Limited per cat, per hour and per day.
// =====================================================================
const PET_LINES = [
  "{c} purrs so loud the floor shakes.",
  "{c} headbutts your hand and demands more.",
  "{c} slow-blinks at you. That's cat for \"I love you\".",
  "{c} flops over for belly rubs. A bold, risky move.",
  "{c} kneads your lap and drools a little.",
  "{c} chirps happily and drops some coins out of nowhere.",
];

export function pet(m, user, num, now = clock()) {
  const S = cfg(m);
  if (m.paused) return fail(PAUSED_MSG);
  if (S.PET_MAX_PER_HOUR < 1 || S.PET_MAX_PER_DAY < 1) return fail("Petting is switched off right now.");
  const u = ensureUser(m, user.id, user.name);
  const mine = ownedBy(m, user.id).filter((f) => m.photos[f]);
  if (!mine.length) return fail("You don't have a cat to pet yet. Claim one in the market channel!");

  // pets this player gave lately (older ones are forgotten)
  const times = (Array.isArray(u.petTimes) ? u.petTimes : []).filter((t) => Number.isFinite(t) && now - t < 24 * HOUR).sort((a, b) => a - b);
  const lastHour = times.filter((t) => now - t < HOUR);
  if (lastHour.length >= S.PET_MAX_PER_HOUR) {
    return fail(`Your hands need a rest! You can pet **${S.PET_MAX_PER_HOUR}** time${S.PET_MAX_PER_HOUR === 1 ? "" : "s"} an hour. Next pet in ${waitText(lastHour[lastHour.length - S.PET_MAX_PER_HOUR] + HOUR - now)}.`);
  }
  if (times.length >= S.PET_MAX_PER_DAY) {
    return fail(`That's all the petting for today (${S.PET_MAX_PER_DAY} a day). Next pet in ${waitText(times[times.length - S.PET_MAX_PER_DAY] + 24 * HOUR - now)}.`);
  }

  const coolLeft = (f) => {
    const t = m.petAt[f] ? Date.parse(m.petAt[f]) : NaN;
    return Number.isFinite(t) ? Math.max(0, t + S.PET_COOLDOWN_MINUTES * 60000 - now) : 0;
  };
  let file;
  if (num !== undefined && num !== null && num !== "") {
    file = findByNumber(m, num);
    if (!file || m.ownership[file] !== user.id) return fail(`You don't own Cat #${num}.`);
    if (isJailed(m, file, now)) return fail(`Cat #${num} is in cat jail for another ${waitText(jailLeft(m, file, now))}. No petting through the bars!`);
    if (coolLeft(file) > 0) return fail(`Cat #${num} is still purring from the last pets. Try again in ${waitText(coolLeft(file))}.`);
  } else {
    const free = mine.filter((f) => !isJailed(m, f, now));
    if (!free.length) return fail("All your cats are in cat jail right now.");
    const ready = free.filter((f) => coolLeft(f) === 0).sort((a, b) => incomeExact(m, b) - incomeExact(m, a) || m.photos[a].id - m.photos[b].id);
    if (!ready.length) return fail(`Your cats are all still purring from earlier pets. The next one is ready in ${waitText(Math.min(...free.map(coolLeft)))}.`);
    file = ready[0];   // the best earner that is ready
  }

  const p = m.photos[file];
  const base = incomeExact(m, file) * S.PET_REWARD_HOURS * (0.75 + rng() * 0.5);
  const lucky = rng() < S.PET_LUCKY_CHANCE;
  const reward = Math.max(S.PET_MIN_COINS, Math.round(base)) * (lucky ? 2 : 1);
  u.coins += reward;
  bump(u, "pets");
  u.catnipUsed = u.catnip > 0;
  if (u.catnipUsed) { u.coins += reward * 2; u.catnip--; }   // catnip: triple
  times.push(now);
  u.petTimes = times;
  m.petAt[file] = new Date(now).toISOString();
  for (const [f, t] of Object.entries(m.petAt)) if (!m.photos[f] || !(now - Date.parse(t) < 24 * HOUR)) delete m.petAt[f];

  const usedCatnip = u.catnipUsed; delete u.catnipUsed;
  const hourLeft = Math.max(0, S.PET_MAX_PER_HOUR - (lastHour.length + 1));
  const dayLeft = Math.max(0, S.PET_MAX_PER_DAY - times.length);
  const line = PET_LINES[Math.floor(rng() * PET_LINES.length)].replace("{c}", `${label(m, file)}`);
  return {
    ok: true, reward, lucky, file,
    message: `${line}\n🐾 **+${coins(reward * (usedCatnip ? 3 : 1))} coins**${lucky ? " ✨ **Lucky pet, double coins!**" : ""}${usedCatnip ? " 🌿 **Catnip, triple!**" : ""} · You now have **${coins(u.coins)}**.\n_Pets left: ${hourLeft} this hour · ${dayLeft} today · Cat #${p.id} rests for ${S.PET_COOLDOWN_MINUTES}m._`,
  };
}

// =====================================================================
// /protect and /steal
// =====================================================================
export function protectedLeft(m, uid, now = clock()) {
  const t = m.users[uid]?.protectedUntil ? Date.parse(m.users[uid].protectedUntil) : NaN;
  return Number.isFinite(t) && t > now ? t - now : 0;
}

// What a /protect button remembers about your protection when it was shown (so a double-click buys once)
export const protectStamp = (m, uid) => Date.parse(m.users[uid]?.protectedUntil || "") || 0;
export function buyProtection(m, user, expectedCost, now = clock(), expectedStamp) {
  if (m.paused) return fail(PAUSED_MSG);
  const S = cfg(m);
  const u = ensureUser(m, user.id, user.name);
  const cost = S.PROTECT_COST;
  if (expectedCost !== undefined && Number(expectedCost) !== cost) return fail(`The price changed to **${coins(cost)} coins**. Open \`/protect\` again to see the current price.`);
  // (null = a button from before this update, which has no stamp: from Season 3 it has to be opened again)
  if (s3On(m) && expectedStamp !== undefined && (expectedStamp === null || Number(expectedStamp) !== protectStamp(m, user.id))) return fail("Your protection changed since this button was shown (a double-click buys only once). Open `/protect` again if you want more.");
  const left = protectedLeft(m, user.id, now);
  const maxMs = Math.max(S.PROTECT_MAX_HOURS, S.PROTECT_HOURS) * HOUR;
  if (left + S.PROTECT_HOURS * HOUR > maxMs) return fail(`You're already protected for ${waitText(left)}, and ${Math.round(maxMs / HOUR)}h is the most you can stack. Come back when it runs lower.`);
  if (u.coins < cost) return fail(`Protection costs **${coins(cost)} coins** but you only have **${coins(u.coins)}**.`);
  u.coins -= cost;
  u.protectedUntil = new Date(now + left + S.PROTECT_HOURS * HOUR).toISOString();
  bump(u, "protects");
  pushLog(m, `${user.name} bought protection`);
  return { ok: true, message: `🛡️ **Protected!** Nobody can steal from you for the next **${waitText(left + S.PROTECT_HOURS * HOUR)}**. You have **${coins(u.coins)} coins** left. (While protected you can't steal either.)` };
}

// How hard a cat is to steal: the more it earns (value x rarity), the harder. A typical Common cat
// (2,500 coins) gets the base chance; cheap cats up to 1.5x easier, top earners down to 0.15x.
const STEAL_TYPICAL_EARNING = 2500;
export function stealChance(m, file) {
  const p = m.photos[file];
  if (!p) return 0;
  const S = cfg(m);
  const earning = Math.max(1, p.value * (S.TIER_INCOME[p.tier] ?? 1));
  const factor = Math.min(1.5, Math.max(0.15, Math.sqrt(STEAL_TYPICAL_EARNING / earning)));
  return Math.min(1, S.STEAL_SUCCESS_CHANCE * factor);
}
const pct = (x) => (x >= 0.1 ? Math.round(x * 100) : Math.round(x * 1000) / 10) + "%";

// A heist is a long shot. A try costs coins and usually fails. A failure is either a quiet getaway or the
// thief getting caught (a fine paid to the victim, and one of the thief's own cats locked up for a while).
export function steal(m, user, targetId, now = clock(), wantNum) {
  const S = cfg(m);
  if (!S.STEAL_ENABLED) return fail("Stealing is switched off right now.");
  if (m.paused) return fail(PAUSED_MSG);
  targetId = String(targetId || "");
  if (!targetId) return fail("Pick who to steal from.");
  if (targetId === user.id) return fail("You can't steal from yourself, silly.");
  const thief = ensureUser(m, user.id, user.name);
  const victim = m.users[targetId];
  if (!victim) return fail("That player isn't in the cat market.");

  if (protectedLeft(m, user.id, now) > 0) return fail("Your guard cats won't sneak out while your own protection is active. Let it run out first.");
  const ready = thief.stealReadyAt ? Date.parse(thief.stealReadyAt) : NaN;
  if (Number.isFinite(ready) && ready > now) return fail(`You're lying low. You can try again in ${waitText(ready - now)}.`);
  const crew = ownedBy(m, user.id).filter((f) => m.photos[f] && !isJailed(m, f, now));
  if (!crew.length) return fail("You need at least one free cat to help with the job.");
  const loot = ownedBy(m, targetId).filter((f) => m.photos[f] && !isJailed(m, f, now) && m.photos[f].tier !== "Godly");   // 👑 Godlies can't be stolen
  if (!loot.length) return fail(`${victim.name} has no cats that could be stolen right now.`);
  let target = null;
  if (wantNum !== undefined && wantNum !== null && wantNum !== "") {
    target = findByNumber(m, wantNum);
    if (!target || m.ownership[target] !== targetId) return fail(`${victim.name} doesn't own Cat #${wantNum}. You weren't charged.`);
    if (isJailed(m, target, now)) return fail(`Cat #${wantNum} is in cat jail right now, even thieves can't get in there. You weren't charged.`);
    if (m.photos[target].tier === "Godly") return fail(`Cat #${wantNum} is 👑 **Godly**. Godly cats can't be stolen. You weren't charged.`);
  }
  const shield = protectedLeft(m, targetId, now);
  if (shield > 0 && !(S.STEAL_SHIELD_DAMAGE_HOURS > 0)) return fail(`🛡️ ${victim.name} is protected right now, so there's no way in. You weren't charged.`);
  const safeUntil = victim.stealImmuneUntil ? Date.parse(victim.stealImmuneUntil) : NaN;
  if (Number.isFinite(safeUntil) && safeUntil > now) return fail(`${victim.name} was robbed recently and their cats are on alert (${waitText(safeUntil - now)} left). Try someone else. You weren't charged.`);
  const cap = slotCap(m, user.id);
  if (ownedBy(m, user.id).length >= cap) return fail(`You'd have nowhere to keep a stolen cat. You own the max of ${cap}, so free up room first (\`/slots\` buys more). You weren't charged.`);
  if (thief.coins < S.STEAL_COST) return fail(`A job costs **${coins(S.STEAL_COST)} coins** and you only have **${coins(thief.coins)}**.`);

  thief.coins -= S.STEAL_COST;
  const iso = (ms) => new Date(now + ms).toISOString();

  // A protected player: the guard cats stop the job, but every attempt wears their protection down
  if (shield > 0) {
    const hit = S.STEAL_SHIELD_DAMAGE_HOURS * HOUR;
    const left = shield - hit;
    if (left > 0) victim.protectedUntil = iso(left); else delete victim.protectedUntil;
    thief.stealReadyAt = iso(S.STEAL_COOLDOWN_HOURS * HOUR);
    pushLog(m, `${user.name} attacked ${victim.name}'s protection`);
    if (left > 0) {
      return {
        ok: true, outcome: "shield", pings: [targetId],
        message: `🛡️ **${victim.name} was protected**, so you couldn't grab a cat. But you knocked **${S.STEAL_SHIELD_DAMAGE_HOURS}h** off their protection (**${waitText(left)}** left). The job cost you **${coins(S.STEAL_COST)} coins**. Try again in ${S.STEAL_COOLDOWN_HOURS}h.`,
        publicMessage: `🛡️💥 **<@${user.id}> attacked <@${targetId}>'s guard cats!** They held, but <@${targetId}>'s protection dropped by **${S.STEAL_SHIELD_DAMAGE_HOURS}h** (${waitText(left)} left).`,
      };
    }
    return {
      ok: true, outcome: "shieldBroken", pings: [targetId],
      message: `💥 **You broke ${victim.name}'s protection!** No cat this time, but their guard cats are down, so next time they're fair game. The job cost you **${coins(S.STEAL_COST)} coins**. Try again in ${S.STEAL_COOLDOWN_HOURS}h.`,
      publicMessage: `💥 **<@${user.id}> broke through <@${targetId}>'s protection!** <@${targetId}>'s guard cats are down and they can be robbed now. Time for \`/protect\`!`,
    };
  }

  // the cat they go for: the one picked, or a random one. Pricier cats are better guarded.
  const file = target || loot[Math.floor(rng() * loot.length)];
  const chance = stealChance(m, file);
  const odds = `_Your odds on ${label(m, file)} were about ${pct(chance)}._`;

  if (rng() < chance) {
    const p = m.photos[file];
    transfer(m, file, user.id);
    cancelSwapsFor(m, file);
    victim.stealImmuneUntil = iso(S.STEAL_IMMUNITY_HOURS * HOUR);
    thief.stealReadyAt = iso(S.STEAL_COOLDOWN_HOURS * HOUR);
    bump(thief, "heists");
    pushLog(m, `${user.name} stole Cat #${p.id} from ${victim.name}`);
    return {
      ok: true, outcome: "success", file, pings: [targetId],
      message: `🥷 **You pulled it off!** You stole ${label(m, file)} (${tierOf(p).name}, worth about ${coins(p.value)}) from <@${targetId}>. It's yours now.\n${odds}`,
      publicMessage: `🥷 **HEIST!** <@${user.id}> snuck into <@${targetId}>'s collection and stole ${label(m, file)} (${tierOf(p).name})! <@${targetId}>'s cats are on alert for ${S.STEAL_IMMUNITY_HOURS}h.`,
    };
  }

  if (rng() < S.STEAL_CAUGHT_CHANCE) {
    const fine = Math.min(thief.coins, Math.max(S.STEAL_FINE_MIN, Math.round(thief.coins * S.STEAL_FINE_PERCENT)));
    thief.coins -= fine;
    victim.coins += fine;
    let jailLine = "", jailPublic = "";
    if (S.STEAL_JAIL_HOURS > 0) {
      const jf = crew[Math.floor(rng() * crew.length)];
      m.jailed[jf] = iso(S.STEAL_JAIL_HOURS * HOUR);
      delete m.forSale[jf];
      cancelSwapsFor(m, jf);
      jailLine = ` ${label(m, jf)} is locked in **cat jail for ${S.STEAL_JAIL_HOURS}h** (no income, can't be sold or swapped).`;
      jailPublic = ` ${label(m, jf)} goes to cat jail for ${S.STEAL_JAIL_HOURS}h.`;
    }
    thief.stealReadyAt = iso(S.STEAL_CAUGHT_COOLDOWN_HOURS * HOUR);
    bump(thief, "busts");
    pushLog(m, `${user.name} was caught trying to rob ${victim.name}`);
    return {
      ok: true, outcome: "caught", pings: [targetId],
      message: `🚨 **Caught red-pawed!** You paid a fine of **${coins(fine)} coins** to <@${targetId}>.${jailLine} You're laying low for ${S.STEAL_CAUGHT_COOLDOWN_HOURS}h.\n${odds}`,
      publicMessage: `🚨 **CAUGHT!** <@${user.id}> tried to rob <@${targetId}> and got caught red-pawed. They paid a fine of **${coins(fine)} coins** to <@${targetId}>.${jailPublic}`,
    };
  }

  thief.stealReadyAt = iso(S.STEAL_COOLDOWN_HOURS * HOUR);
  return { ok: true, outcome: "slipped", message: `😼 You slipped away with nothing. Nobody saw you, but the job cost you **${coins(S.STEAL_COST)} coins**. Try again in ${S.STEAL_COOLDOWN_HOURS}h.\n${odds}` };
}

// =====================================================================
// Cat shop. Short boosts pay back a bit more than they cost; cozy beds are a slow, permanent upgrade.
// Prices follow the cat's (or your) income, so they are fair for small and big collections alike.
// =====================================================================
export const SHOP = {
  treat: { emoji: "🐟", name: "Fish Treat", boost: 1, hours: 2, priceHours: 1.5, min: 500, about: "one cat earns **double** for 2 hours" },
  yarn: { emoji: "🧶", name: "Yarn Ball", boost: 0.5, hours: 2, priceHours: 0.8, min: 1000, about: "**all** your cats earn **+50%** for 2 hours" },
  catnip: { emoji: "🌿", name: "Catnip", charges: 3, maxCharges: 9, about: "your next **3 pets pay triple**" },
  bed: { emoji: "🛏️", name: "Cozy Bed", boost: 0.1, max: 3, priceHours: 30, about: "one cat earns **+10% forever** (up to 3 beds, stays with the cat)" },
};

export function treatLeft(m, file, now = clock()) {
  const t = m.treats?.[file] ? Date.parse(m.treats[file]) : NaN;
  return Number.isFinite(t) && t > now ? t - now : 0;
}

export function bump(u, key, n = 1) {
  u.stats = u.stats || {}; u.stats[key] = (u.stats[key] || 0) + n;
  // this week's counts too (for the weekly quests; they start over every Monday)
  const wk = weekOf();
  if (!u.week || u.week.n !== wk) u.week = { n: wk, c: {} };
  u.week.c[key] = (u.week.c[key] || 0) + n;
}

// What an item costs this player (or for this cat) right now; null when it can't be bought
export function shopPrice(m, uid, item, file) {
  const S = cfg(m);
  if (item === "catnip") return S.SHOP_CATNIP_COST;
  if (item === "yarn") return Math.max(SHOP.yarn.min, Math.round(SHOP.yarn.priceHours * ownedBy(m, uid).reduce((t, f) => t + baseRate(m, f, S), 0)));
  if (!file || !m.photos[file]) return null;
  if (item === "treat") return Math.max(SHOP.treat.min, Math.round(SHOP.treat.priceHours * baseRate(m, file, S) * treatBoost(m, file)));
  if (item === "bed") {
    const p = m.photos[file];
    const plain = p.value * S.DIVIDEND_RATE * (S.TIER_INCOME[p.tier] ?? 1);
    return Math.max(1000, Math.round(SHOP.bed.priceHours * plain * ((p.beds || 0) + 1)));
  }
  return null;
}

export function shopView(m, uid, now = clock()) {
  const u = m.users[uid];
  const mine = ownedBy(m, uid).filter((f) => m.photos[f]).sort((a, b) => baseRate(m, b) - baseRate(m, a));
  const ex = mine[0];
  const exNote = (item) => (ex ? ` · for your ${label(m, ex)}: **${coins(shopPrice(m, uid, item, ex))}**` : "");
  const yarnLeft = u?.yarnUntil && Date.parse(u.yarnUntil) > now ? ` · ⏳ running, ${waitText(Date.parse(u.yarnUntil) - now)} left` : "";
  const lines = [
    `${SHOP.treat.emoji} **${SHOP.treat.name}**: ${SHOP.treat.about}. Costs 1.5 hours of that cat's pay${exNote("treat")}`,
    `${SHOP.yarn.emoji} **${SHOP.yarn.name}**: ${SHOP.yarn.about}. **${coins(shopPrice(m, uid, "yarn"))} coins** for you${yarnLeft}`,
    `${SHOP.catnip.emoji} **${SHOP.catnip.name}**: ${SHOP.catnip.about}. **${coins(cfg(m).SHOP_CATNIP_COST)} coins**${u?.catnip ? ` · you have ${u.catnip} left` : ""}`,
    `${SHOP.bed.emoji} **${SHOP.bed.name}**: ${SHOP.bed.about}. Each bed costs more than the last${exNote("bed")}`,
  ];
  return `🛍️ **Cat Shop** · you have **${coins(u ? u.coins : cfg(m).START_COINS)} coins**\n${lines.join("\n")}\n\nBuy with \`/shop item:<pick> cat:<number>\` (cat only needed for Fish Treat and Cozy Bed).`;
}

export function buyItem(m, user, item, num, now = clock()) {
  if (m.paused) return fail(PAUSED_MSG);
  const it = SHOP[item];
  if (!it) return fail("Pick something from the shop.");
  const u = ensureUser(m, user.id, user.name);
  let file = null;
  if (item === "treat" || item === "bed") {
    if (num === undefined || num === null || num === "") return fail(`Which cat? Use \`/shop item:${item} cat:<number>\`.`);
    file = findByNumber(m, num);
    if (!file || m.ownership[file] !== user.id) return fail(`You don't own Cat #${num}.`);
    if (item === "treat" && !(treatBoost(m, file) > 0)) return fail(`Treats can't be used on ${m.photos[file].tier} cats right now.`);
    if (item === "treat" && m.treats[file] && Date.parse(m.treats[file]) > now) return fail(`Cat #${num} is still enjoying its treat (${waitText(Date.parse(m.treats[file]) - now)} left).`);
    if (item === "bed" && (m.photos[file].beds || 0) >= SHOP.bed.max) return fail(`Cat #${num} already has the most beds (${SHOP.bed.max}). Spoiled!`);
  }
  if (item === "yarn") {
    if (!ownedBy(m, user.id).length) return fail("You need a cat to play with the yarn!");
    if (u.yarnUntil && Date.parse(u.yarnUntil) > now) return fail(`Your cats are still playing with the last yarn ball (${waitText(Date.parse(u.yarnUntil) - now)} left).`);
  }
  if (item === "catnip" && (u.catnip || 0) + it.charges > it.maxCharges) return fail(`You can hold up to ${it.maxCharges} catnip pets. Use some first!`);
  const price = shopPrice(m, user.id, item, file);
  if (u.coins < price) return fail(`${it.emoji} ${it.name} costs **${coins(price)} coins** but you only have **${coins(u.coins)}**.`);
  u.coins -= price;
  bump(u, "shopSpent", price);
  let what;
  bump(u, `spent_${item}`, price);
  bump(u, "shopBuys");
  if (item === "treat") { m.treats[file] = new Date(now + it.hours * HOUR).toISOString(); what = `${label(m, file)} earns **${treatBoost(m, file) >= 1 ? "double" : `+${Math.round(treatBoost(m, file) * 100)}%`}** for the next ${it.hours} hours`; }
  if (item === "yarn") { u.yarnUntil = new Date(now + it.hours * HOUR).toISOString(); what = `all your cats earn **+50%** for the next ${it.hours} hours`; }
  if (item === "catnip") { u.catnip = (u.catnip || 0) + it.charges; what = `your next **${u.catnip} pets** pay triple`; }
  if (item === "bed") { const p = m.photos[file]; p.beds = (p.beds || 0) + 1; p.bedPaid = (p.bedPaid || 0) + price; bump(u, "beds"); what = `${label(m, file)} now has **${p.beds} bed${p.beds === 1 ? "" : "s"}** and earns **+${p.beds * 10}%** forever`; }
  pushLog(m, `${user.name} bought a ${it.name}`);
  return { ok: true, message: `${it.emoji} **${it.name}** bought for **${coins(price)} coins**: ${what}! You have **${coins(u.coins)} coins** left.` };
}

// =====================================================================
// Badges. Checked after every action; each new one pays BADGE_REWARD coins.
// =====================================================================
const st = (u, k) => (u.stats && u.stats[k]) || 0;
const ownsTier = (m, uid, tier) => ownedBy(m, uid).some((f) => m.photos[f]?.tier === tier);
export const BADGES = [
  { id: "first", emoji: "🐾", name: "First Paws", desc: "Own your first cat", test: (m, uid) => ownedBy(m, uid).length >= 1 },
  { id: "collector", emoji: "📚", name: "Collector", desc: "Own 10 cats at once", test: (m, uid) => ownedBy(m, uid).length >= 10 },
  { id: "fullhouse", emoji: "🏠", name: "Full House", desc: "Own 20 cats at once", test: (m, uid) => ownedBy(m, uid).length >= 20 },
  { id: "legend", emoji: "🟣", name: "Legendary", desc: "Own a Legendary cat", test: (m, uid) => ownsTier(m, uid, "Legendary") },
  { id: "golden", emoji: "✨", name: "Golden Touch", desc: "Own a Golden cat", test: (m, uid) => ownsTier(m, uid, "Golden") },
  { id: "ultra", emoji: "💎", name: "Ultra Rare", desc: "Own a 💎 Ultra cat", test: (m, uid) => ownsTier(m, uid, "Ultra") },
  { id: "godly", emoji: "👑", name: "Godlike", desc: "Own a 👑 Godly cat", test: (m, uid) => ownsTier(m, uid, "Godly") },
  { id: "ny2027", emoji: "🎆", name: "Rang in 2027", desc: "Claimed a cat at the 2027 New Year drop party", test: (m, uid) => (m.eventClaims?.ny2027?.[uid] || 0) > 0 },
  { id: "streak7", emoji: "🔥", name: "On Fire", desc: "Reach a 7-day /daily streak", test: (m, uid, u) => (u.bestStreak || 0) >= 7 },
  { id: "streak30", emoji: "☄️", name: "Unstoppable", desc: "Reach a 30-day /daily streak", test: (m, uid, u) => (u.bestStreak || 0) >= 30 },
  { id: "whisperer", emoji: "🤲", name: "Cat Whisperer", desc: "Pet cats 100 times", test: (m, uid, u) => st(u, "pets") >= 100 },
  { id: "trader", emoji: "🤝", name: "Trader", desc: "Buy, sell or trade a cat with another player", test: (m, uid, u) => st(u, "trades") >= 1 },
  { id: "thief", emoji: "🥷", name: "Master Thief", desc: "Pull off a heist", test: (m, uid, u) => st(u, "heists") >= 1 },
  { id: "busted", emoji: "🚨", name: "Busted", desc: "Get caught stealing", test: (m, uid, u) => st(u, "busts") >= 1 },
  { id: "fortress", emoji: "🛡️", name: "Fortress", desc: "Buy protection", test: (m, uid, u) => st(u, "protects") >= 1 },
  { id: "spender", emoji: "🛍️", name: "Big Spender", desc: "Spend 100,000 coins in the shop", test: (m, uid, u) => st(u, "shopSpent") >= 100000 },
  { id: "cozy", emoji: "🛏️", name: "Spoiled Rotten", desc: "Give a cat 3 cozy beds", test: (m, uid) => ownedBy(m, uid).some((f) => (m.photos[f]?.beds || 0) >= 3) },
  { id: "rich", emoji: "💰", name: "Fat Cat", desc: "Reach 1,000,000 net worth", test: (m, uid) => netWorth(m, uid) >= 1000000 },
  { id: "alchemist", emoji: "🔀", name: "Alchemist", desc: "Fuse cats into a rarer one (/fuse)", test: (m, uid, u) => st(u, "fusions") >= 1 },
  { id: "recruiter", emoji: "📣", name: "Recruiter", desc: "Invite a friend who sticks around (/invite)", test: (m, uid, u) => st(u, "invites") >= 1 },
  { id: "holiday", emoji: "🎄", name: "Holiday Spirit", desc: "Own a 🎄 Holiday cat (December event)", test: (m, uid) => ownedBy(m, uid).some((f) => m.photos[f]?.holiday) },
];

// Gives any badges the player has just earned; returns them (and pays the reward)
export function checkBadges(m, uid) {
  const u = m.users[uid];
  if (!u) return [];
  u.badges = u.badges || {};
  const fresh = BADGES.filter((b) => !u.badges[b.id] && b.test(m, uid, u));
  const reward = cfg(m).BADGE_REWARD;
  for (const b of fresh) { u.badges[b.id] = new Date(clock()).toISOString(); u.coins += reward; }
  if (fresh.length) pushLog(m, `${u.name} earned ${fresh.map((b) => `${b.emoji} ${b.name}`).join(", ")}`);
  return fresh.map((b) => ({ emoji: b.emoji, name: b.name, desc: b.desc, reward }));
}

export function badgesView(m, uid) {
  const u = m.users[uid] || {};
  const have = u.badges || {};
  const got = BADGES.filter((b) => have[b.id]);
  const lines = BADGES.map((b) => `${have[b.id] ? "✅" : "🔒"} ${b.emoji} **${b.name}**: ${b.desc}`);
  const pr = prestigeOf(m, uid);
  const prLine = `🏛️ **Prestige:** ${pr.title ? `${pr.title.emoji} **${pr.title.title}**` : "no title yet"} · ${coins(pr.points)} points (every season's final net worth adds up)${pr.next ? ` · next: ${pr.next.emoji} ${pr.next.title} at ${coins(pr.next.min)}` : ""}\n\n`;
  return prLine + `🏅 **Your badges (${got.length}/${BADGES.length})** · each new one pays **${coins(cfg(m).BADGE_REWARD)} coins**\n${lines.join("\n")}` +
    (u.streak ? `\n\n🔥 Current /daily streak: **${u.streak} day${u.streak === 1 ? "" : "s"}** (best ${u.bestStreak || u.streak})` : "");
}

// =====================================================================
// Leaderboard: one message in its own channel that is kept up to date
// =====================================================================
export const BOARD_TOP = 10;
export const BOARD_WIDE = 20;
const MEDALS = ["🥇", "🥈", "🥉"];

const BOARD_COLOR = 0xf5b700;   // the gold bar down the side of the leaderboard

// One leaderboard row: medal or place, the player (a mention: shows their name, never pings), net worth
function boardRow(m, t, i, now) {
  const place = i < MEDALS.length ? MEDALS[i] : `**${i + 1}.**`;
  const pr = prestigeOf(m, t.uid).title;
  return `${place} <@${t.uid}>${pr ? ` ${pr.emoji}` : ""} — 💰 \`${coins(t.worth)}\`${protectedLeft(m, t.uid, now) > 0 ? " 🛡️" : ""}`;
}

export function boardLines(m, n, now = clock()) {
  const rows = leaderboard(m, n).map((t, i) => boardRow(m, t, i, now));
  if (rows.length > MEDALS.length) rows.splice(MEDALS.length, 0, "");   // a gap after the podium
  return rows;
}

// The #1 player's most valuable cat is the picture in the corner
function boardPicture(m) {
  const top = leaderboard(m, 1)[0];
  if (!top) return null;
  const best = ownedBy(m, top.uid).filter((f) => m.photos[f]).sort((a, b) => m.photos[b].value - m.photos[a].value)[0];
  return best ? photoUrl(best) : null;
}

function boardEmbed(m, n, now, extra = "") {
  const rows = boardLines(m, n, now);
  const pic = boardPicture(m);
  const embed = {
    title: `🏆 Cat Leaderboard - Top ${n} - Net Worth`,
    description: seasonLine(m, now) + (rows.length ? rows.join("\n") : "_Nobody is playing yet. Claim a cat in the market channel!_") + extra,
    color: BOARD_COLOR,
    footer: { text: "Net worth = coins + the value of your cats · Updates every minute · Last update" },
    timestamp: new Date(now).toISOString(),
  };
  if (pic) embed.thumbnail = { url: pic };
  return embed;
}

export function boardBody(m, now = clock()) {
  return {
    content: "",
    embeds: [boardEmbed(m, BOARD_TOP, now)],
    allowed_mentions: { parse: [] },
    components: [{ type: 1, components: [{ type: 2, style: 2, label: `Show top ${BOARD_WIDE}`, emoji: { name: "📊" }, custom_id: "board:top20" }] }],
  };
}

// What the "Show top 20" button shows (only to the person who pressed it)
export function boardWideBody(m, uid, now = clock()) {
  const all = leaderboard(m, Infinity);
  const rank = all.findIndex((t) => t.uid === uid);
  const you = rank < 0 ? "You're not on the board yet. Claim a cat or collect `/daily`!" : `You're **#${rank + 1}** of ${all.length} with 💰 \`${coins(all[rank].worth)}\`.`;
  return { content: "", embeds: [boardEmbed(m, BOARD_WIDE, now, `\n\n${you}`)], allowed_mentions: { parse: [] } };
}

// Updates the leaderboard message (or posts it the first time / if someone deleted it).
// Calls that overlap are merged so a burst of activity causes a burst of one or two edits, not dozens.
// Edits are also spaced a little apart, which keeps the bot well under Discord's edit limits.
let boardRun = null, boardQueued = false, boardLastAt = 0, boardGapMs = 2500;
export function setBoardGap(ms) { boardGapMs = ms; }
export function refreshBoard() {
  if (!process.env.LEADERBOARD_CHANNEL_ID) return Promise.resolve({ ok: false, skipped: true, message: "LEADERBOARD_CHANNEL_ID is not set" });
  if (boardRun) { boardQueued = true; return boardRun; }
  boardRun = (async () => {
    try {
      let result;
      do {
        const wait = boardLastAt + boardGapMs - Date.now();
        if (wait > 0) await sleep(wait);
        boardQueued = false;
        try { result = await refreshBoardOnce(); } finally { boardLastAt = Date.now(); }
      } while (boardQueued);
      return result;
    } finally { boardRun = null; }
  })();
  return boardRun;
}
// Same, but never throws (used after other work, where a leaderboard hiccup must not matter)
export async function refreshBoardSafe() {
  try { return await refreshBoard(); } catch (e) { console.error("leaderboard refresh failed:", e); return { ok: false, message: e.message }; }
}

async function refreshBoardOnce() {
  const channelId = process.env.LEADERBOARD_CHANNEL_ID;
  const { market } = await readMarket();
  const body = boardBody(market, clock());
  const old = market.board;
  if (old && old.messageId && old.channelId === channelId) {
    try {
      await discord.editMessage(channelId, old.messageId, body);
      await syncTopCatSafe(market);
      return { ok: true, edited: true, message: "Leaderboard updated." };
    } catch (e) {
      if (!/\(404\)/.test(e.message)) throw e;   // 404 = somebody deleted it: post a fresh one below
    }
  }
  const msg = await discord.postMessage(channelId, body);
  let duplicate = false;
  await mutate((m) => {
    if (m.board?.messageId && m.board.channelId === channelId && m.board.messageId !== old?.messageId) { duplicate = true; return { noSave: true }; }
    m.board = { channelId, messageId: msg.id };
    return { ok: true };
  }, "Leaderboard: save message");
  if (duplicate) { try { await discord.deleteMessage(channelId, msg.id); } catch (e) { /* best effort */ } }
  await syncTopCatSafe(market);
  return { ok: true, posted: !duplicate, message: duplicate ? "Leaderboard updated." : "Leaderboard posted." };
}

// =====================================================================
// 👑 Top Cat: the #1 player on the leaderboard wears a special role (TOP_CAT_ROLE_ID in GUILD_ID).
// Checked every time the leaderboard refreshes (every minute). When the crown changes hands it
// moves the role and says so in the market channel (at most once every TOP_CAT_ANNOUNCE_MINUTES,
// so two players swapping #1 back and forth can't spam the channel).
// =====================================================================
export const TOP_CAT_ANNOUNCE_MINUTES = 30;
const topCatRolePath = (uid) => `/guilds/${process.env.GUILD_ID}/members/${uid}/roles/${process.env.TOP_CAT_ROLE_ID}`;

export async function syncTopCat(m0) {
  if (!process.env.TOP_CAT_ROLE_ID || !process.env.GUILD_ID) return { skipped: true };
  const top = leaderboard(m0, 1)[0];
  const want = top && top.worth > 0 ? top.uid : null;
  if ((m0.topCat?.uid || null) === want && (!want || m0.topCat.synced)) return { same: true };

  // Claim the change in market.json first, so two servers refreshing at once don't both announce it
  let plan = null;
  await mutate((m) => {
    const cur = m.topCat || null;
    if ((cur?.uid || null) === want && (!want || cur.synced)) { plan = null; return { noSave: true }; }
    const now = clock();
    const changed = (cur?.uid || null) !== want;
    const lastAnn = m.topCatAnnouncedAt ? Date.parse(m.topCatAnnouncedAt) : 0;
    plan = {
      prev: changed ? cur?.uid || null : null,
      next: want,
      announce: changed && !!want && !(now - lastAnn < TOP_CAT_ANNOUNCE_MINUTES * 60000),
    };
    m.topCat = want ? { uid: want, since: changed || !cur?.since ? new Date(now).toISOString() : cur.since, synced: false } : null;
    if (plan.announce) m.topCatAnnouncedAt = new Date(now).toISOString();
    return { ok: true };
  }, "Top Cat: the crown moves");
  if (!plan) return { same: true };

  if (plan.prev && plan.prev !== plan.next) {
    try { await discord.del(topCatRolePath(plan.prev)); }
    catch (e) { if (!/\((404|403)\)/.test(e.message)) console.error("Top Cat: could not take the role back:", e); }
  }
  if (plan.next) {
    await discord.put(topCatRolePath(plan.next));
    await mutate((m) => {
      if (m.topCat?.uid !== plan.next || m.topCat.synced) return { noSave: true };
      m.topCat.synced = true;
      return { ok: true };
    }, "Top Cat: role given");
  }
  if (plan.announce) {
    await postToMarket(plan.prev
      ? `👑 **<@${plan.next}> is the new Top Cat!** They knocked <@${plan.prev}> off the #1 spot on the leaderboard and get the 👑 Top Cat role until someone passes them.`
      : `👑 **<@${plan.next}> is the Top Cat!** #1 on the leaderboard wears the 👑 Top Cat role until someone passes them.`, [plan.next]);
  }
  return { ok: true, changed: plan.prev !== plan.next, ...plan };
}
export async function syncTopCatSafe(m) {
  try { return await syncTopCat(m); } catch (e) { console.error("Top Cat sync failed:", e); return { ok: false, message: e.message }; }
}

// =====================================================================
// Server layout tools for the admin API (only ever act on GUILD_ID). Moving a channel never
// changes its permissions (lock_permissions: false).
// =====================================================================
const SNOWFLAKE = /^\d{15,25}$/;
export async function guildTool(op, args = {}) {
  const g = process.env.GUILD_ID;
  if (!g) return fail("Add GUILD_ID in Vercel first (then redeploy).");
  const brief = (c) => ({ id: c.id, name: c.name, type: c.type, parent_id: c.parent_id || null, position: c.position, overwrites: (c.permission_overwrites || []).map((o) => `${o.id}:${o.allow}/${o.deny}`).sort() });
  switch (op) {
    case "listChannels": { const l = await discord.get(`/guilds/${g}/channels`); return { ok: true, channels: (Array.isArray(l) ? l : []).map(brief) }; }
    case "listRoles": { const l = await discord.get(`/guilds/${g}/roles`); return { ok: true, roles: (Array.isArray(l) ? l : []).map((r) => ({ id: r.id, name: r.name, position: r.position, color: r.color, hoist: r.hoist, managed: r.managed, permissions: r.permissions })) }; }
    case "moveChannels": {
      const list = Array.isArray(args.moves) ? args.moves : [];
      if (!list.length || list.some((x) => !SNOWFLAKE.test(String(x.id)))) return fail("moves must be a list of { id, position, parent_id }.");
      const body = list.map((x) => ({ id: String(x.id), position: Number(x.position), ...(x.parent_id !== undefined ? { parent_id: x.parent_id, lock_permissions: false } : {}) }));
      await discord.patch(`/guilds/${g}/channels`, body);
      return { ok: true, message: `Moved ${body.length} channel(s).` };
    }
    case "editChannel": {
      if (!SNOWFLAKE.test(String(args.id))) return fail("Which channel?");
      const ch = await discord.get(`/channels/${args.id}`);
      if (ch?.guild_id !== g) return fail("That channel isn't in this server.");
      const patch = {};
      if (typeof args.name === "string" && args.name.trim()) patch.name = args.name.trim().slice(0, 100);
      if (typeof args.topic === "string") patch.topic = args.topic.slice(0, 1024);
      if (!Object.keys(patch).length) return fail("Nothing to change.");
      const c = await discord.patch(`/channels/${args.id}`, patch);
      return { ok: true, message: `Updated #${c?.name || args.id}.`, channel: c ? brief(c) : null };
    }
    case "createChannel": {
      const type = [0, 2, 4, 5].includes(Number(args.type)) ? Number(args.type) : 0;
      if (typeof args.name !== "string" || !args.name.trim()) return fail("Give the channel a name.");
      const body = { name: args.name.trim().slice(0, 100), type };
      if (args.parent_id) body.parent_id = String(args.parent_id);
      if (typeof args.topic === "string") body.topic = args.topic.slice(0, 1024);
      if (Number.isInteger(args.position)) body.position = args.position;
      const c = await discord.post(`/guilds/${g}/channels`, body);
      return { ok: true, message: `Created #${c?.name}.`, channel: c ? brief(c) : null };
    }
    case "createRole": {
      if (typeof args.name !== "string" || !args.name.trim()) return fail("Give the role a name.");
      const r = await discord.post(`/guilds/${g}/roles`, { name: args.name.trim().slice(0, 100), color: Number(args.color) || 0, hoist: args.hoist === true, mentionable: false, permissions: "0" });
      return { ok: true, message: `Created role ${r?.name}.`, role: r ? { id: r.id, name: r.name, position: r.position } : null };
    }
    case "moveRole": {
      if (!SNOWFLAKE.test(String(args.id)) || !Number.isInteger(args.position)) return fail("moveRole needs { id, position }.");
      await discord.patch(`/guilds/${g}/roles`, [{ id: String(args.id), position: args.position }]);
      return { ok: true, message: "Role moved." };
    }
    case "poll": {
      // A Discord poll posted by the bot, e.g. to let the community vote on changes
      const ch = String(args.channel_id || "");
      if (!SNOWFLAKE.test(ch)) return fail("Which channel?");
      const info = await discord.get(`/channels/${ch}`);
      if (info?.guild_id !== g) return fail("That channel isn't in this server.");
      const q = typeof args.question === "string" ? args.question.trim() : "";
      const answers = Array.isArray(args.answers) ? args.answers : [];
      if (!q || q.length > 300) return fail("The question must be 1 to 300 characters.");
      if (answers.length < 2 || answers.length > 10) return fail("A poll needs 2 to 10 answers.");
      const bad = answers.find((a) => typeof a?.text !== "string" || !a.text.trim() || a.text.length > 55);
      if (bad) return fail(`Every answer needs 1 to 55 characters ("${String(bad?.text || "").slice(0, 60)}" doesn't fit).`);
      const hours = Number.isInteger(args.hours) && args.hours >= 1 && args.hours <= 768 ? args.hours : 24;
      const body = {
        poll: {
          question: { text: q },
          answers: answers.map((a) => ({ poll_media: { text: a.text.trim(), ...(a.emoji ? { emoji: { name: String(a.emoji) } } : {}) } })),
          duration: hours,
          allow_multiselect: args.multi === true,
          layout_type: 1,
        },
        allowed_mentions: args.everyone === true ? { parse: ["everyone"] } : { parse: [] },
      };
      if (typeof args.content === "string" && args.content.trim()) body.content = args.content.slice(0, 2000);
      const msg = await discord.postMessage(ch, body);
      return { ok: true, message: `Poll posted (${hours}h).`, messageId: msg?.id || null };
    }
    case "syncTopCat": {
      const { market } = await readMarket();
      return { ok: true, message: "Top Cat checked.", result: await syncTopCat(market) };
    }
    default: return fail(`Unknown guild tool "${op}".`);
  }
}

// A public line in the market channel (heists, busts). Best effort: the game never waits on it.
export async function postToMarket(content, pings = []) {
  const channelId = process.env.MARKET_CHANNEL_ID;
  if (!channelId || !content) return null;
  try { return await discord.postMessage(channelId, { content, allowed_mentions: { users: pings } }); }
  catch (e) { console.error("could not post to the market channel:", e); return null; }
}

// =====================================================================
// Posting a cat for people to claim (used by the hourly tick and by admin "spawn")
// =====================================================================
function editionLine(m, file) {
  const p = m?.photos?.[file] || {};
  if (!(p.edition > 1)) return "";
  const orig = m.photos[baseFile(file)];
  return `📄 **Edition ${p.edition}** of this photo${orig ? ` (the original is Cat #${orig.id})` : ""}\n`;
}
function listingBody(p, file, headline = "New listing", m = null) {
  const t = tierOf(p);
  return {
    content:
      `${t.emoji} **${headline}: Cat #${p.id}** (${t.name})${t.name === "Golden" ? " ✨ GOLDEN CAT ✨" : t.name === "Ultra" ? " 💎💎 **ULTRA CAT** 💎💎" : t.name === "Godly" ? " 👑👑 **GODLY CAT** 👑👑" : ""}\n` +
      (p.edition > 1 ? (m ? editionLine(m, file) : `📄 **Edition ${p.edition}** of this photo\n`) : "") +
      (p.holiday ? `🎄 **Holiday cat!** A collectible from the ${p.holiday} December event\n` : "") +
      `Worth about **${coins(p.value)} coins**. First to click claims it for free!\n${photoUrl(file)}`,
    components: [{ type: 1, components: [{ type: 2, style: 3, label: "Claim this cat", emoji: { name: "🐾" }, custom_id: `claim:${file}` }] }],
    allowed_mentions: { parse: [] },
  };
}

// ❓ A mystery listing: the photo and the Cat #, but not the rarity (that's rolled when someone claims it)
function mysteryBody(p, file) {
  return {
    content:
      `❓ **Mystery cat: Cat #${p.id}**\n` +
      (p.edition > 1 ? `📄 **Edition ${p.edition}** of this photo\n` : "") +
      (p.holiday ? `🎄 **Holiday cat!** A collectible from the ${p.holiday} December event\n` : "") +
      `Its rarity is decided the moment someone claims it. Could be ⚪ Common... or ✨ **GOLDEN**. First to click finds out!\n${photoUrl(file)}`,
    components: [{ type: 1, components: [{ type: 2, style: 1, label: "Claim the mystery cat", emoji: { name: "❓" }, custom_id: `claim:${file}` }] }],
    allowed_mentions: { parse: [] },
  };
}
export const isMystery = (m, file) => !!(m.listing?.mystery && m.listing.photo === file && !m.ownership[file]);

const expiredBody = (file) => ({ content: `⌛ **Expired.** Nobody claimed this one in time.\n${photoUrl(file)}`, components: [], allowed_mentions: { parse: [] } });

// =====================================================================
// Hourly tick: prices move, a new cat is listed (income is paid continuously, see accrue)
// =====================================================================
export async function runTick() {
  const channelId = process.env.MARKET_CHANNEL_ID;
  if (!channelId) throw new Error("MARKET_CHANNEL_ID is not set");
  const images = await listImages();
  const imageSet = new Set(images);
  const summary = { removed: 0, expiredSwaps: 0, listed: null, expiredListing: false, expiredDrops: 0, paused: false, payday: null };

  // Step 0: new players waiting for their starter cat get first pick, before the hourly listing
  summary.starters = await deliverStartersSafe(images);

  // Step 1: update the numbers and choose what to list
  const step1 = await mutate((m) => {
    if (m.paused) { summary.paused = true; return { noSave: true, paused: true }; }
    summary.paused = false; summary.removed = 0; summary.expiredSwaps = 0; summary.listed = null; summary.payday = null; summary.advent = null;   // (this function can run again after a conflict)
    const S = cfg(m);
    const now = clock();

    // payday: what everyone's cats paid them since the last tick (income itself is paid every minute)
    const paid = [];
    for (const [uid, u] of Object.entries(m.users)) {
      const earned = u.earned || 0;
      if (u.earnedMark === undefined) { u.earnedMark = earned; continue; }
      if (earned > u.earnedMark) paid.push({ uid, amount: earned - u.earnedMark });
      u.earnedMark = earned;
    }
    if (paid.length) {
      paid.sort((a, b) => b.amount - a.amount);
      const total = paid.reduce((t, x) => t + x.amount, 0);
      summary.payday = { total, players: paid.length, top: paid.slice(0, 5) };
      pushLog(m, `💸 Payday: cats paid out ${coins(total)} coins to ${paid.length} player${paid.length === 1 ? "" : "s"}`);
    }

    // photos deleted from the repo: refund owners, forget the cat
    for (const file of Object.keys(m.photos)) {
      if (imageSet.has(baseFile(file))) continue;
      const owner = m.ownership[file];
      if (owner) ensureUser(m, owner).coins += Math.round(m.photos[file].value);
      releaseToPool(m, file);
      delete m.photos[file];
      summary.removed++;
    }
    m.drops = m.drops.filter((d) => imageSet.has(baseFile(d.photo)));
    for (const [id, s] of Object.entries(m.swaps)) {
      if (catList(s.give).some((f) => !m.photos[f]) || catList(s.want).some((f) => !m.photos[f]) || now - new Date(s.at).getTime() > S.SWAP_EXPIRE_HOURS * HOUR) {
        delete m.swaps[id]; summary.expiredSwaps++;
      }
    }

    // prices drift
    for (const p of Object.values(m.photos)) {
      let next = p.value * (1 + (rng() * 2 - 1) * S.VALUE_DRIFT);
      const t = tierOf(p);
      next += ((t.min + t.max) / 2 - next) * S.VALUE_PULL;   // values wander, but stay near their rarity
      p.value = p.tier === "Godly" ? Math.round(Math.min(GODLY.max, Math.max(GODLY.min, next)))   // 👑 never drops below 1M
        : Math.round(Math.min(S.MAX_VALUE, Math.max(S.MIN_VALUE, next)));
    }

    // admin-spawned cats that nobody claimed in time
    const due = m.drops.filter((d) => now - new Date(d.at).getTime() >= (d.advent ? S.ADVENT_HOLD_HOURS * 60 : d.join ? S.JOIN_DROP_MINUTES : S.DROP_MINUTES) * 60000);
    m.drops = m.drops.filter((d) => !due.includes(d));

    // new listing
    const prev = m.listing;
    const listable = images.filter((f) => f.length <= 80);   // button ids are limited to 100 characters
    const open = new Set(m.drops.map((d) => d.photo));
    const notUltra = (f) => !isTop(m.photos[f]?.tier);   // 💎👑 never listed again
    const free = listable.filter((f) => !m.ownership[f] && f !== prev?.photo && !open.has(f) && notUltra(f));
    const pool = free.length ? free : listable.filter((f) => !m.ownership[f] && !open.has(f) && notUltra(f));
    // returning cats (sold to the bank etc.) come back first, every other hour, so new cats still appear too
    m.respawn = m.respawn.filter((f) => m.photos[f] && !isTop(m.photos[f].tier) && !m.ownership[f] && imageSet.has(baseFile(f)) && baseFile(f).length <= 80 && !open.has(f));
    let listing = null;
    const back = !m.lastWasRespawn ? m.respawn.find((f) => f !== prev?.photo) : null;
    // every photo has an owner: list a copy (edition) of one instead
    const edition = !back && !pool.length ? nextEdition(m, listable.filter((f) => f !== prev?.photo && !open.has(f))) : null;
    if (back || pool.length || edition) {
      const file = back || edition || pool[Math.floor(rng() * pool.length)];
      if (back) m.respawn = m.respawn.filter((f) => f !== back);
      m.lastWasRespawn = !!back;
      const p = ensurePhoto(m, file);
      listing = { photo: file, messageId: null, channelId, postedAt: new Date(now).toISOString(), ...(back ? { respawn: true } : {}), ...(S.MYSTERY_LISTINGS === 1 ? { mystery: true } : {}) };
      m.listing = listing;
      summary.listed = { file, id: p.id, tier: p.tier, value: p.value, ...(p.edition > 1 ? { edition: p.edition } : {}) };
      delete m.soldOutAt;
    } else if (!m.soldOutAt) {
      m.soldOutAt = new Date(now).toISOString();   // say it once, not every hour
      summary.soldOut = true;
    }
    // 🎁 advent gift: one extra free cat a day, Dec 1-25, with the first tick from ADVENT_HOUR (Detroit time).
    // Always a brand-new 🎄 Holiday cat, never Common; on Christmas Day it's Golden.
    let advent = null;
    const today = localParts(now);
    const dayKey = `${today.year}-${today.month}-${today.day}`;
    if (holidayOn(m, now) && today.hour >= S.ADVENT_HOUR && m.adventDay !== dayKey) {
      m.adventDay = dayKey;
      const taken = new Set([...open, listing?.photo, prev?.photo].filter(Boolean));
      const fresh = listable.filter((f) => !m.photos[f] && !taken.has(f));
      const file = fresh.length ? fresh[Math.floor(rng() * fresh.length)] : nextEdition(m, listable.filter((f) => !taken.has(f)));
      if (file) {
        const p = ensurePhoto(m, file);
        const t = today.day === 25 ? GOLDEN : p.tier === "Common" ? TIERS[1] : null;
        if (t && p.tier !== t.name) { p.tier = t.name; p.value = Math.round(t.min + rng() * (t.max - t.min)); }
        p.holiday = today.year;
        m.drops.push({ photo: file, messageId: null, channelId, at: new Date(now).toISOString(), advent: today.day });
        advent = { file, day: today.day, p: { ...p }, edLine: editionLine(m, file) };
        summary.advent = { file, id: p.id, tier: p.tier, day: today.day };
        pushLog(m, `🎁 Advent gift (day ${today.day}): Cat #${p.id}`);
      }
    }
    return { prev, due, listing, advent, mystery: !!listing?.mystery, p: listing ? { ...m.photos[listing.photo] } : null, edLine: listing ? editionLine(m, listing.photo) : "" };
  }, "Market tick");
  if (step1.paused) return summary;

  // Step 2: post the listing
  if (step1.listing) {
    const headline = step1.listing.respawn ? "Back in the market" : step1.p.edition > 1 ? "New edition" : "New listing";
    const body = step1.mystery ? mysteryBody(step1.p, step1.listing.photo) : listingBody(step1.p, step1.listing.photo, headline);
    if (step1.edLine) body.content = body.content.replace(/📄[^\n]*\n/, step1.edLine);
    const msg = await discord.postMessage(channelId, body);
    // Step 3: remember the message so it can be marked expired next hour
    await mutate((m) => {
      if (m.listing?.photo !== step1.listing.photo) return { noSave: true };
      m.listing.messageId = msg.id;
      return { ok: true };
    }, "Market tick: save listing");
  }

  if (step1.advent) {
    const a = step1.advent;
    try {
      const body = listingBody(a.p, a.file, a.day === 25 ? "🎄 Christmas gift" : `🎁 Advent gift, day ${a.day}`);
      if (a.edLine) body.content = body.content.replace(/📄[^\n]*\n/, a.edLine);
      body.content = body.content.replace("First to click claims it for free!", a.day === 25 ? "Merry Christmas! First to click claims it for free!" : "A free gift every day until Christmas. First to click claims it!");
      const msg = await discord.postMessage(channelId, body);
      await mutate((m) => {
        const d = m.drops.find((x) => x.photo === a.file && !x.messageId);
        if (!d) return { noSave: true };
        d.messageId = msg.id;
        return { ok: true };
      }, "Market tick: save advent gift");
    } catch (e) {
      console.error("could not post the advent gift:", e);
      try { await mutate((m) => { m.drops = m.drops.filter((d) => d.photo !== a.file); delete m.adventDay; return { ok: true }; }, "Market tick: advent gift failed"); } catch (e2) { /* the next tick tries again */ }
    }
  }

  if (summary.soldOut) {
    try { await discord.postMessage(channelId, { content: "🐱 **Sold out!** Every cat (and every edition) has an owner, so there's no new cat this hour. Sell one to the bank with `/sell` and it comes back to the market.", allowed_mentions: { parse: [] } }); }
    catch (e) { console.error("could not post the sold-out notice:", e); }
  }

  // Payday post (best effort)
  if (summary.payday) {
    const medals = ["🥇", "🥈", "🥉", "4.", "5."];
    const lines = summary.payday.top.map((t, i) => `${medals[i]} <@${t.uid}> +${coins(t.amount)}`).join(" · ");
    try { await discord.postMessage(channelId, { content: `💸 **Payday!** Cats paid out **${coins(summary.payday.total)} coins** to ${summary.payday.players} player${summary.payday.players === 1 ? "" : "s"} this hour.\n${lines}`, allowed_mentions: { parse: [] } }); }
    catch (e) { console.error("could not post payday:", e); }
  }

  // Step 4: the previous listing and any old drops, if nobody claimed them, are closed
  const toClose = [step1.prev, ...step1.due].filter((x) => x && x.messageId && x.channelId);
  if (toClose.length) {
    try {
      const { market } = await readMarket();
      for (const d of toClose) {
        try {
          const owner = market.ownership[d.photo];
          if (owner) {
            // claimed some other way (or its "Claimed" edit was lost): make sure no Claim button is left showing
            await discord.editMessage(d.channelId, d.messageId, claimedBody(market, d.photo, owner));
            continue;
          }
          await discord.editMessage(d.channelId, d.messageId, expiredBody(d.photo));
          if (d === step1.prev) summary.expiredListing = true; else summary.expiredDrops++;
        } catch (e) { console.error("could not close an old listing:", e); }
      }
    } catch (e) { console.error("could not check old listings:", e); }
  }
  // Step 5: catch any joins since the last check (the /api/members job does this every few minutes too)
  summary.members = await watchMembersSafe(images);
  return summary;
}

// =====================================================================
// 📣 Joins and invites
// The bot can't hear Discord events, so it looks at the member list and the invite counters
// (every few minutes via /api/members, and every hourly tick) and works out what's new:
//   - someone new joined          -> a free welcome cat drops in the market (first to click gets it)
//   - an invite counter went up   -> that's who invited them; the inviter's reward is held until the
//                                    new member has stayed INVITE_HOLD_HOURS and used the bot once
// Needs "Server Members Intent" switched on for the bot (Discord Developer Portal -> Bot).
// =====================================================================
const DISCORD_EPOCH = 1420070400000n;
export const accountAgeMs = (uid, now = clock()) => { try { return now - Number((BigInt(uid) >> 22n) + DISCORD_EPOCH); } catch (e) { return 0; } };
const INVITE_EXPIRE_DAYS = 7;   // a pending reward whose new member never uses the bot is dropped after this
const ordinal = (n) => `${n}${[11, 12, 13].includes(n % 100) ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;

async function fetchMembers(guild) {
  const all = [];
  let after = "0";
  for (let page = 0; page < 20; page++) {
    const batch = await discord.get(`/guilds/${guild}/members?limit=1000&after=${after}`);
    if (!Array.isArray(batch) || !batch.length) break;
    all.push(...batch);
    if (batch.length < 1000) break;
    after = batch[batch.length - 1].user.id;
  }
  return all.filter((x) => x?.user?.id).map((x) => ({ id: x.user.id, bot: !!x.user.bot, joinedAt: x.joined_at, name: x.nick || x.user.global_name || x.user.username }));
}

// The cat a join or an invite brings: a photo nobody has yet, else a new edition. null if none is left.
function freshCat(m, images, exclude) {
  const ok = images.filter((f) => f.length <= 80 && !exclude.has(f));
  const fresh = ok.filter((f) => !m.photos[f]);
  return fresh.length ? fresh[Math.floor(rng() * fresh.length)] : nextEdition(m, ok);
}

function setTier(m, file, t) {
  const p = m.photos[file];
  if (p.tier !== t.name) { p.tier = t.name; p.value = Math.round(t.min + rng() * (t.max - t.min)); }
}

// The pure part (easy to test): given who is in the server now and the invite counters, update the
// market and say what to post.  members: [{id, bot, joinedAt, name}], invites: [{code, uses, inviter}] or null
export function processMembers(m, members, invites, images, now = clock()) {
  const S = cfg(m);
  const out = { init: false, joined: [], drops: [], rewards: [], left: 0 };
  const present = new Set(members.map((x) => x.id));
  const uses = invites ? Object.fromEntries(invites.map((v) => [v.code, v.uses || 0])) : null;
  m.inviteCodes ||= {};

  // first run: remember everyone already here, nothing to reward
  if (!m.memberSeen) {
    m.memberSeen = Object.fromEntries(members.map((x) => [x.id, new Date(now).toISOString()]));
    if (uses) m.inviteUses = uses;
    m.invites ||= {};
    out.init = true;
    return out;
  }
  m.invites ||= {};

  // which invites were used since last time (one entry per use)
  const usedBy = [];
  const bots = new Set(members.filter((x) => x.bot).map((x) => x.id));
  if (uses && m.inviteUses) {
    const before = m.inviteUses;
    for (const v of invites) {
      const n = (v.uses || 0) - (before[v.code] || 0);
      let by = m.inviteCodes[v.code] || v.inviter || null;   // links made with /invite belong to the player, not the bot
      if (bots.has(by)) by = null;
      for (let k = 0; k < n; k++) usedBy.push(by);
    }
  }
  if (uses) m.inviteUses = { ...uses, ...Object.fromEntries(Object.keys(m.inviteCodes).filter((c) => !(c in uses)).map((c) => [c, m.inviteUses?.[c] || 0])) };

  const newcomers = members.filter((x) => !x.bot && !m.memberSeen[x.id]).sort((a, b) => String(a.joinedAt).localeCompare(String(b.joinedAt)));
  for (const x of members) if (!m.memberSeen[x.id]) m.memberSeen[x.id] = new Date(now).toISOString();
  // who invited whom: certain only when the counts line up (or every use was the same person's link)
  const inviters = new Set(usedBy);
  const sameInviter = usedBy.length && inviters.size === 1 ? usedBy[0] : null;
  const attribute = () => (sameInviter && usedBy.length >= newcomers.length ? sameInviter : null);   // several people's links at once: can't tell who's who

  const hourAgo = now - HOUR;
  m.joinDropTimes = (m.joinDropTimes || []).filter((t) => Date.parse(t) > hourAgo);
  const taken = new Set([m.listing?.photo, ...m.drops.map((d) => d.photo)].filter(Boolean));
  newcomers.forEach((x) => {
    const oldEnough = accountAgeMs(x.id, now) >= S.MIN_ACCOUNT_AGE_DAYS * 24 * HOUR;
    const by = usedBy.length ? attribute() : null;
    out.joined.push({ id: x.id, by, oldEnough });
    pushLog(m, `📣 ${x.name || "someone"} joined the server${by ? ` (invited by ${m.users[by]?.name || "a member"})` : ""}`);
    if (by && by !== x.id && S.INVITE_REWARDS === 1) {
      m.invites[x.id] = { by, at: new Date(now).toISOString(), status: oldEnough ? "pending" : "too-new" };
    }
    if (S.JOIN_DROPS === 1 && oldEnough && m.joinDropTimes.length < S.JOIN_DROPS_PER_HOUR && !m.paused) {
      const file = freshCat(m, images, taken);
      if (file) {
        taken.add(file);
        ensurePhoto(m, file);
        m.drops.push({ photo: file, messageId: null, channelId: null, at: new Date(now).toISOString(), join: x.id });
        m.joinDropTimes.push(new Date(now).toISOString());
        out.drops.push({ file, newcomer: x.id, by, p: { ...m.photos[file] }, edLine: editionLine(m, file) });
      }
    }
  });

  // pending invite rewards: pay the ones whose new member stayed and played
  for (const [uid, inv] of Object.entries(m.invites)) {
    if (inv.status !== "pending") continue;
    const age = now - Date.parse(inv.at);
    if (!present.has(uid)) { inv.status = "left"; out.left++; continue; }
    if (age < S.INVITE_HOLD_HOURS * HOUR || !m.users[uid]) {
      if (age > INVITE_EXPIRE_DAYS * 24 * HOUR) inv.status = "expired";
      continue;
    }
    if (S.INVITE_REWARDS !== 1 || m.paused) continue;
    if (!present.has(inv.by)) { inv.status = "inviter-left"; continue; }
    const u = ensureUser(m, inv.by);
    const n = (u.stats?.invites || 0) + 1;
    const golden = S.INVITE_GOLDEN_EVERY > 0 && n % S.INVITE_GOLDEN_EVERY === 0;
    const file = freshCat(m, images, taken);
    u.coins += S.INVITE_COINS;
    bump(u, "invites");
    inv.status = "paid";
    inv.paidAt = new Date(now).toISOString();
    let cat = null;
    if (file) {
      taken.add(file);
      const p = ensurePhoto(m, file);
      if (golden) setTier(m, file, GOLDEN);
      else if (TIERS.findIndex((t) => t.name === p.tier) < 2) setTier(m, file, TIERS[2]);   // at least Rare
      u.extraSlots = (u.extraSlots || 0) + 1;   // the reward cat comes with its own slot
      transfer(m, file, inv.by);
      inv.cat = file;
      cat = file;
    }
    pushLog(m, `📣 ${u.name || "someone"} got an invite reward${cat ? `: Cat #${m.photos[cat].id} (${m.photos[cat].tier})` : ""}`);
    out.rewards.push({ by: inv.by, newcomer: uid, n, file: cat, golden, coins: S.INVITE_COINS });
  }
  if (out.rewards.length) for (const r of out.rewards) checkBadges(m, r.by);
  return out;
}

// Reads Discord, updates the market, posts the drops and rewards. Safe to run from several places at once.
export async function watchMembers(images = null) {
  const guild = process.env.GUILD_ID;
  const channelId = process.env.MARKET_CHANNEL_ID;
  if (!guild || !channelId) return { ok: false, skipped: true, message: "GUILD_ID or MARKET_CHANNEL_ID is not set" };
  let members;
  try { members = await fetchMembers(guild); }
  catch (e) {
    const msg = String(e?.message || e);
    return { ok: false, message: /403|50001|Missing Access/i.test(msg) ? "Discord won't share the member list: turn on Server Members Intent (Developer Portal -> Bot)." : `Couldn't read the member list: ${msg}` };
  }
  let invites = null;
  try { const v = await discord.get(`/guilds/${guild}/invites`); invites = Array.isArray(v) ? v.map((x) => ({ code: x.code, uses: x.uses || 0, inviter: x.inviter?.id || null })) : null; }
  catch (e) { console.error("could not read invites (rewards need Manage Server):", e); }
  images = images || (await listImages());
  const res = await mutate((m) => {
    const look = () => JSON.stringify([m.memberSeen, m.inviteUses, m.invites, m.drops.length]);
    const before = look();
    const out = processMembers(m, members, invites, images);
    return look() === before ? { noSave: true, ok: true, out } : { ok: true, out };   // nothing new: no GitHub save
  }, "Market: members check");
  const out = res.out;

  for (const d of out.drops) {
    try {
      const body = listingBody(d.p, d.file, "🎉 Welcome drop");
      if (d.edLine) body.content = body.content.replace(/📄[^\n]*\n/, d.edLine);
      body.content = `🎉 **Cat spawned from ${d.by ? `<@${d.by}> inviting <@${d.newcomer}>` : `<@${d.newcomer}> joining`}!**\n` + body.content.replace("First to click claims it for free!", `First to click claims it! (Welcome, <@${d.newcomer}>: try \`/daily\` to get started.)`);
      body.allowed_mentions = { users: [d.newcomer] };
      const msg = await discord.postMessage(channelId, body);
      await mutate((m) => {
        const x = m.drops.find((y) => y.photo === d.file && !y.messageId);
        if (!x) return { noSave: true };
        x.messageId = msg.id; x.channelId = channelId;
        return { ok: true };
      }, "Market: save welcome drop");
    } catch (e) {
      console.error("could not post a welcome drop:", e);
      try { await mutate((m) => { m.drops = m.drops.filter((y) => !(y.photo === d.file && !y.messageId)); return { ok: true }; }, "Market: welcome drop failed"); } catch (e2) { /* the tick tidies up */ }
    }
  }
  for (const r of out.rewards) {
    try {
      const { market } = await readMarket();
      const cat = r.file ? `${label(market, r.file)} (**${market.photos[r.file].tier}**${r.golden ? `, every ${ordinal(cfg(market).INVITE_GOLDEN_EVERY)} invite is Golden!` : ""}) **with a free slot** + ` : "";
      await discord.postMessage(channelId, {
        content: `📣 **Invite reward!** <@${r.by}> invited <@${r.newcomer}>, who stuck around. Reward: ${cat}💰 **${coins(r.coins)} coins**. That's invite #${r.n}! Get your own link with \`/invite\`.`,
        allowed_mentions: { users: [r.by] },
      });
    } catch (e) { console.error("could not post an invite reward:", e); }
  }
  return { ok: true, init: out.init, joined: out.joined.length, drops: out.drops.length, rewards: out.rewards.length, left: out.left };
}
export async function watchMembersSafe(images) {
  try { return await watchMembers(images); } catch (e) { console.error("members check failed:", e); return { ok: false, message: String(e?.message || e) }; }
}

// /invite: a personal invite link (made by the bot, so the bot remembers it's yours) plus your stats
export async function myInvite(user) {
  const guild = process.env.GUILD_ID;
  const ch = process.env.INVITE_CHANNEL_ID || process.env.MARKET_CHANNEL_ID;
  if (!guild || !ch) return fail("Invites aren't set up yet.");
  let { market: m } = await readMarket();
  let code = Object.entries(m.inviteCodes || {}).find(([, uid]) => uid === user.id)?.[0];
  if (!code) {
    const inv = await discord.post(`/channels/${ch}/invites`, { max_age: 0, max_uses: 0, unique: true });
    code = inv.code;
    await mutate((mm) => {
      mm.inviteCodes ||= {};
      const had = Object.entries(mm.inviteCodes).find(([, uid]) => uid === user.id)?.[0];
      if (had) { code = had; return { noSave: true, ok: true }; }
      mm.inviteCodes[code] = user.id;
      mm.inviteUses ||= {};
      mm.inviteUses[code] = 0;
      ensureUser(mm, user.id, user.name);
      return { ok: true };
    }, `Market: ${user.name} gets an invite link`);
    m = (await readMarket()).market;
  }
  const S = cfg(m);
  const mine = Object.entries(m.invites || {}).filter(([, v]) => v.by === user.id);
  const paid = mine.filter(([, v]) => v.status === "paid").length;
  const pending = mine.filter(([, v]) => v.status === "pending").length;
  const next = (m.users[user.id]?.stats?.invites || 0) + 1;
  const goldenNext = S.INVITE_GOLDEN_EVERY > 0 && next % S.INVITE_GOLDEN_EVERY === 0;
  return {
    ok: true,
    message: `📣 **Your invite link:** https://discord.gg/${code}\n\n` +
      `Every friend who joins with it drops a 🎉 **welcome cat** in the market right away. Once they've stayed ${S.INVITE_HOLD_HOURS}h and used the bot once, **you** get:\n` +
      `• a **Rare or better** cat${S.INVITE_GOLDEN_EVERY ? ` (every ${ordinal(S.INVITE_GOLDEN_EVERY)} one is ✨ **Golden**)` : ""} with a **free slot** for it\n• 💰 **${coins(S.INVITE_COINS)} coins**\n\n` +
      `So far: **${paid}** rewarded · **${pending}** waiting${goldenNext ? "\n✨ Your **next** rewarded invite is a **Golden** cat!" : ""}\n` +
      `_Accounts under ${S.MIN_ACCOUNT_AGE_DAYS} days old and people who joined before don't count._`,
  };
}


// =====================================================================
// 🔀 /fuse: your cheapest spare cats of one rarity merge into one cat of the next rarity.
// The best of them stays (with its photo, number and beds) and moves up; the others are used up.
// =====================================================================
const FUSE_STEPS = [
  { from: "Common", to: "Uncommon", key: "FUSE_COMMON" },
  { from: "Uncommon", to: "Rare", key: "FUSE_UNCOMMON" },
  { from: "Rare", to: "Legendary", key: "FUSE_RARE" },
  { from: "Legendary", to: "Golden", key: "FUSE_LEGENDARY" },
  { from: "Golden", to: "Ultra", key: "FUSE_GOLDEN" },
  { from: "Ultra", to: "Godly", key: "FUSE_ULTRA" },
];
export const aOrAn = (word) => (/^[aeiou]/i.test(word) ? "an" : "a");
export const tierByName = (name) => (name === GOLDEN.name ? GOLDEN : name === ULTRA.name ? ULTRA : name === GODLY.name ? GODLY : TIERS.find((t) => t.name === name));
// 👑 how many more Godlies can still be crafted
export const godlyLeft = (m) => Math.max(0, cfg(m).GODLY_MAX_CRAFTS - (m.godlyCrafted || 0));
export function fuseStep(m, tierName) {
  const st = FUSE_STEPS.find((x) => x.from === tierName);
  return st ? { ...st, need: cfg(m)[st.key] } : null;
}

// Which cats a fuse would use: the cheapest ones of that rarity that are free to use
// (not in jail, not up for sale, no cozy beds). Returns { ok, step, cats } or a failure.
// 🛏️ What a cat's beds cost. Beds bought since Dec 25 2026 remember their price; older ones are
// worked out at today's bed prices (each bed costs more than the last).
export function bedCost(m, file) {
  const p = m.photos[file];
  if (!p || !(p.beds > 0)) return 0;
  if (p.bedPaid > 0) return p.bedPaid;
  const S = cfg(m);
  const plain = p.value * S.DIVIDEND_RATE * (S.TIER_INCOME[p.tier] ?? 1);
  let t = 0;
  for (let k = 1; k <= p.beds; k++) t += Math.max(1000, Math.round(SHOP.bed.priceHours * plain * k));
  return t;
}
export const BED_REFUND = 0.5;   // fusing away a cat with beds pays back half of what the beds cost
export const bedRefund = (m, file) => Math.floor(bedCost(m, file) * BED_REFUND);
// Which cat a fuse keeps: the one with the most spent on beds (so the fewest beds are lost), then the best value
function fuseKeeper(m, files) {
  return files.slice().sort((a, b) => bedCost(m, b) - bedCost(m, a) || m.photos[b].value - m.photos[a].value)[0];
}
const fuseUsable = (m, uid, tierName, now) => ownedBy(m, uid).filter((f) => m.photos[f]?.tier === tierName && !isJailed(m, f, now) && !m.forSale[f]);

export function fusePlan(m, uid, tierName, now = clock()) {
  const step = fuseStep(m, tierName);
  if (!step) return fail("Pick Common, Uncommon, Rare, Legendary, Golden or Ultra.");
  if (!(step.need > 0)) return fail(`Fusing ${tierName} cats is switched off right now.`);
  if (step.to === "Godly" && godlyLeft(m) <= 0) return fail(`All **${cfg(m).GODLY_MAX_CRAFTS}** 👑 Godly cats have already been crafted. No more can ever be made.`);
  const mine = ownedBy(m, uid).filter((f) => m.photos[f]?.tier === tierName);
  // cats without beds first (cheapest first), then cats with beds (cheapest beds first)
  const free = fuseUsable(m, uid, tierName, now).sort((a, b) => (bedCost(m, a) > 0) - (bedCost(m, b) > 0) || bedCost(m, a) - bedCost(m, b) || m.photos[a].value - m.photos[b].value);
  if (free.length < step.need) {
    const skipped = mine.length - free.length;
    return fail(`You need **${step.need} ${tierName}** cats to make 1 ${tierByName(step.to).emoji} **${step.to}**, but you have **${free.length}** you can use${skipped ? ` (${skipped} more are in jail or up for sale, so they're kept out)` : ""}.`);
  }
  const cats = free.slice(0, step.need);
  const keep = fuseKeeper(m, cats);
  const bedded = cats.filter((f) => f !== keep && m.photos[f].beds > 0);   // these lose their beds
  return { ok: true, step, cats, keep, bedded, refund: bedded.reduce((t, f) => t + bedRefund(m, f), 0), bedsLost: bedded.reduce((t, f) => t + m.photos[f].beds, 0) };
}

export function fuse(m, user, tierName, ids, now = clock()) {
  if (m.paused) return fail(PAUSED_MSG);
  const plan = fusePlan(m, user.id, tierName, now);
  if (!plan.ok) return plan;
  const want = String(ids || "").split(",").map(Number);
  const files = want.map((n) => findByNumber(m, n));
  const usable = new Set(fuseUsable(m, user.id, tierName, now));
  if (files.length !== plan.step.need || files.some((f) => !f || !usable.has(f)) || new Set(files).size !== files.length) {
    return fail("Your cats changed since you looked. Run `/fuse` again to see the new plan.");
  }
  const u = ensureUser(m, user.id, user.name);
  const keep = fuseKeeper(m, files);   // the one with the most beds (or the best one) moves up, beds and all
  const bedded = files.filter((f) => f !== keep && m.photos[f].beds > 0);
  const refund = bedded.reduce((t, f) => t + bedRefund(m, f), 0);
  const bedsLost = bedded.reduce((t, f) => t + m.photos[f].beds, 0);
  if (refund > 0) { u.coins += refund; bump(u, "bedRefunds", refund); }
  const to = tierByName(plan.step.to);
  const nums = files.map((f) => `#${m.photos[f].id}`);   // (read before the used-up cats are deleted)
  for (const f of files) {
    cancelSwapsFor(m, f);
    if (f === keep) continue;
    // used up for good: they used to go back to the market/vault, which let people buy them back and fuse again forever
    releaseToPool(m, f);
    delete m.treats[f];
    delete m.photos[f];
    m.respawn = m.respawn.filter((x) => x !== f);
  }
  delete m.treats[keep];
  setTier(m, keep, to);
  m.acquired[keep] = new Date(now).toISOString();
  bump(u, "fusions");
  const k = m.photos[keep];
  let nth = 0;
  if (to.name === "Godly") { nth = m.godlyCrafted = (m.godlyCrafted || 0) + 1; k.godlyNo = nth; }
  pushLog(m, `🔀 ${user.name} fused ${files.length} ${tierName} cats into Cat #${k.id} (${to.name})${refund ? `, ${bedsLost} beds refunded for ${coins(refund)}` : ""}`);
  const big = to.name === "Godly" ? ` 👑👑 **A GODLY CAT!** (${nth} of ${cfg(m).GODLY_MAX_CRAFTS}) 👑👑` : to.name === "Ultra" ? " 💎💎 **AN ULTRA CAT!** 💎💎" : to.name === "Golden" ? " ✨✨ **A GOLDEN CAT!** ✨✨" : "";
  return {
    ok: true,
    keep,
    to: to.name,
    announce: to.name === "Godly" || (to.name === "Ultra" && cfg(m).ULTRA_ANNOUNCE === 1) || ((to.name === "Golden" || to.name === "Ultra") && cfg(m).FUSE_ANNOUNCE >= 1) || (to.name === "Legendary" && cfg(m).FUSE_ANNOUNCE >= 2),   // only Ultras by default: other fuses flooded the channel
    publicMessage: to.name === "Godly"
      ? `👑👑👑 **A GODLY CAT WAS CRAFTED!** 👑👑👑\n<@${user.id}> fused **${files.length} Ultra** cats into 👑 **Cat #${k.id}**, now a **Godly** worth about **${coins(k.value)} coins**!\nThat's Godly **${nth} of ${cfg(m).GODLY_MAX_CRAFTS}**. ${godlyLeft(m) ? `Only **${godlyLeft(m)}** left to craft, ever.` : "That was the **last one**. No more can ever be crafted."}\n${photoUrl(keep)}`
      : to.name === "Ultra"
      ? `💎💎💎 **AN ULTRA CAT WAS CRAFTED!** 💎💎💎\n<@${user.id}> fused **${files.length} Golden** cats into 💎 **Cat #${k.id}**, now an **Ultra** worth about **${coins(k.value)} coins**!\n${photoUrl(keep)}`
      : null,
    freed: files.length - 1,
    refund,
    message: `🔀 <@${user.id}> fused **${files.length} ${tierName}** cats (${nums.join(", ")}) into ${to.emoji} **Cat #${k.id}**, now ${aOrAn(to.name)} **${to.name}** worth about **${coins(k.value)} coins**!${big}` +
      (refund ? `\n🛏️ ${bedsLost} cozy bed${bedsLost === 1 ? " was" : "s were"} removed from the used-up cats. You got half back: **${coins(refund)} coins**.` : ""),
  };
}

// =====================================================================
// 🏦 /bank: sell a cat to the bank, or pay for a random cat out of the vault. The vault is every cat
// nobody owns that isn't up for claiming right now (unclaimed listings, bank sales, fuse leftovers...).
// =====================================================================
export function vaultCats(m, uid, now = clock()) {
  const open = new Set([m.listing?.photo, ...m.drops.map((d) => d.photo)].filter(Boolean));
  return Object.keys(m.photos).filter((f) => {
    if (m.ownership[f] || open.has(f) || baseFile(f).length > 80) return false;
    const p = m.photos[f];
    if (isTop(p.tier)) return false;   // 💎👑 never sold by the bank
    return !(p.bankSoldBy === uid && now - Date.parse(p.bankSoldAt) < 24 * HOUR);   // no buying back what you just sold
  });
}
const ALL_TIERS = () => [...TIERS, GOLDEN, ULTRA, GODLY];
// random-cat buys this player made in the last 24 hours (oldest first)
const bankBuysToday = (u, now) => (Array.isArray(u?.bankBuyTimes) ? u.bankBuyTimes : []).filter((t) => Number.isFinite(t) && now - t < 24 * HOUR).sort((a, b) => a - b);
export function bankSellable(m, uid, now = clock()) {
  const hold = cfg(m).BANK_HOLD_HOURS * HOUR;
  return ownedBy(m, uid).filter((f) => m.photos[f] && !isJailed(m, f, now) && now - new Date(m.acquired[f] || 0).getTime() >= hold)
    .sort((a, b) => m.photos[a].value - m.photos[b].value);
}
export function bankView(m, uid, now = clock()) {
  const S = cfg(m);
  const wallet = m.users[uid] ? m.users[uid].coins : S.START_COINS;
  const vault = vaultCats(m, uid, now);
  const count = Object.fromEntries(ALL_TIERS().map((t) => [t.name, 0]));
  for (const f of vault) count[tierOf(m.photos[f]).name]++;
  const mix = ALL_TIERS().filter((t) => count[t.name]).map((t) => `${t.emoji} ${count[t.name]}`).join(" · ");
  const cost = S.BANK_RANDOM_COST;
  const left = Math.max(0, S.BANK_RANDOM_PER_DAY - bankBuysToday(m.users[uid], now).length);
  const buttons = [{ type: 2, style: 1, label: "Sell a cat to the bank", emoji: { name: "🏦" }, custom_id: "bank:sell" }];
  if (cost > 0) buttons.push({ type: 2, style: 3, label: `Buy a random cat (${coins(cost)})`, emoji: { name: "🎲" }, custom_id: `bank:buy:${cost}:${bankBuysToday(m.users[uid], now).length}`, disabled: !vault.length || !left });
  return {
    content: `🏦 **The Bank** · you have **${coins(wallet)} coins**

` +
      `🏦 **Sell:** the bank pays **${Math.round(S.BANK_SELL_RATE * 100)}%** of a cat's value (cats you've owned at least ${S.BANK_HOLD_HOURS}h).
` +
      (cost > 0
        ? `🎲 **Buy a random cat** from the vault for **${coins(cost)} coins**. You find out what you got after you pay!
` +
          (vault.length ? `The vault has **${vault.length}** unclaimed cats: ${mix}` : "The vault is empty right now.") +
          `\nYou can buy **${left}** more today (${S.BANK_RANDOM_PER_DAY} per 24h).`
        : "🎲 The vault is closed right now."),
    components: [{ type: 1, components: buttons }],
    allowed_mentions: { parse: [] },
  };
}
const backRow = { type: 1, components: [{ type: 2, style: 2, label: "Back", emoji: { name: "↩️" }, custom_id: "bank:back" }] };
export function bankSellMenu(m, uid, now = clock()) {
  const S = cfg(m);
  const list = bankSellable(m, uid, now);
  if (!list.length) {
    return { content: `🏦 None of your cats can be sold to the bank right now. The bank only buys cats you've owned for **${S.BANK_HOLD_HOURS}h** that aren't in cat jail.`, components: [backRow], allowed_mentions: { parse: [] } };
  }
  const options = list.slice(0, 25).map((f) => {
    const p = m.photos[f], t = tierOf(p);
    return { label: `Cat #${p.id} · ${t.name}${p.edition > 1 ? ` · Ed. ${p.edition}` : ""}`, value: String(p.id), description: `Worth ${coins(p.value)} · the bank pays ${coins(Math.floor(p.value * S.BANK_SELL_RATE))}`, emoji: { name: t.emoji } };
  });
  return {
    content: `🏦 **Which cat do you want to sell?** Cheapest first${list.length > 25 ? ` (showing 25 of ${list.length}; use \`/sell cat:<number>\` for the rest)` : ""}. You'll get to confirm.`,
    components: [{ type: 1, components: [{ type: 3, custom_id: "bank:pick", placeholder: "Pick a cat to sell", options }] }, backRow],
    allowed_mentions: { parse: [] },
  };
}
export function bankConfirm(m, uid, num) {
  const file = findByNumber(m, num);
  if (!file || m.ownership[file] !== uid) return { content: `❌ You don't own Cat #${num} anymore.`, components: [backRow], allowed_mentions: { parse: [] } };
  const p = m.photos[file];
  return {
    content: `🏦 Sell ${label(m, file)} (${tierOf(p).name}) to the bank for about **${coins(Math.floor(p.value * cfg(m).BANK_SELL_RATE))} coins**?
It goes into the vault, where someone else can get it.
${photoUrl(file)}`,
    components: [{ type: 1, components: [
      { type: 2, style: 4, label: "Sell it", emoji: { name: "🏦" }, custom_id: `bank:sellok:${p.id}` },
      { type: 2, style: 2, label: "Back", emoji: { name: "↩️" }, custom_id: "bank:back" },
    ] }],
    allowed_mentions: { parse: [] },
  };
}

export function buyRandom(m, user, expectedCost, now = clock(), expectedBought) {
  if (m.paused) return fail(PAUSED_MSG);
  const S = cfg(m);
  const cost = S.BANK_RANDOM_COST;
  if (!(cost > 0)) return fail("The bank's vault is closed right now.");
  if (expectedCost !== undefined && Number(expectedCost) !== cost) return fail(`The price changed to **${coins(cost)} coins**. Open \`/bank\` again to see it.`);
  const u = ensureUser(m, user.id, user.name);
  const cap = slotCap(m, user.id);
  if (ownedBy(m, user.id).length >= cap) return fail(`You already own the max of ${cap} cats. Sell or fuse one first, or buy more room with \`/slots\`.`);
  const today = bankBuysToday(u, now);
  if (s3On(m) && expectedBought !== undefined && (expectedBought === null || Number(expectedBought) !== today.length)) return fail("You already bought a cat with this button (a double-click buys only once). Open `/bank` again to buy another.");
  if (today.length >= S.BANK_RANDOM_PER_DAY) return fail(`You've bought your **${S.BANK_RANDOM_PER_DAY}** random cats for today. The next one unlocks in ${waitText(today[today.length - S.BANK_RANDOM_PER_DAY] + 24 * HOUR - now)}.`);
  if (u.coins < cost) return fail(`A random cat costs **${coins(cost)} coins** but you only have **${coins(u.coins)}**.`);
  const vault = vaultCats(m, user.id, now);
  if (!vault.length) return fail("The vault is empty right now. Check back after some cats go unclaimed!");
  const file = vault[Math.floor(rng() * vault.length)];
  u.coins -= cost;
  u.bankBuyTimes = [...today, now];
  m.respawn = m.respawn.filter((f) => f !== file);
  transfer(m, file, user.id);
  cancelSwapsFor(m, file);
  bump(u, "bankBuys");
  const p = m.photos[file], t = tierOf(p);
  pushLog(m, `🎲 ${user.name} bought a random cat from the bank: Cat #${p.id} (${t.name})`);
  const big = t.name === "Ultra" ? " 💎💎 **AN ULTRA!** 💎💎" : t.name === "Golden" ? " ✨✨ **A GOLDEN CAT!** ✨✨" : t.name === "Legendary" ? " 🟣 **Legendary!**" : "";
  return { ok: true, file, tier: t.name, message: `🎲 The bank reaches into the vault and pulls out... ${t.emoji} **Cat #${p.id}**, ${aOrAn(t.name)} **${t.name}** worth about **${coins(p.value)} coins**!${big}\nYou paid ${coins(cost)} and have **${coins(u.coins)} coins** left.` };
}

// =====================================================================
// 🎁 Starter cats: a new player's first command queues one (ensureUser), and the bot hands it over
// right after that command, on the next members check, or on the next hourly tick, whichever is first.
// =====================================================================
export function processStarters(m, images, now = clock()) {
  const out = [];
  if (m.paused) return out;
  const taken = new Set([m.listing?.photo, ...m.drops.map((d) => d.photo)].filter(Boolean));
  for (const [uid, u] of Object.entries(m.users)) {
    if (u.starter !== "pending") continue;
    if (cfg(m).STARTER_CAT !== 1) { delete u.starter; continue; }
    if (ownedBy(m, uid).length >= slotCap(m, uid)) { u.starter = "skipped"; continue; }
    // an unowned Common waiting to come back first (keeps new photos for the market), else a new photo or edition.
    // Rarer returning cats are left for the market: handing one out as a starter turned it into a Common for good.
    const waiting = (m.respawn || []).find((f) => m.photos[f] && !m.ownership[f] && !taken.has(f) && (!s3On(m) || m.photos[f].tier === "Common"));
    const file = waiting || freshCat(m, images, taken);
    if (!file) continue;   // nothing left right now: try again next time
    taken.add(file);
    if (waiting) m.respawn = m.respawn.filter((f) => f !== waiting);
    ensurePhoto(m, file);
    setTier(m, file, TIERS[0]);
    transfer(m, file, uid);
    u.starter = file;
    pushLog(m, `🎁 ${u.name || "someone"} got a starter cat: Cat #${m.photos[file].id}`);
    out.push({ uid, file, id: m.photos[file].id, value: m.photos[file].value });
  }
  return out;
}

export async function deliverStarters(images = null) {
  const channelId = process.env.MARKET_CHANNEL_ID;
  const peek = (await readMarket()).market;
  if (!Object.values(peek.users).some((u) => u.starter === "pending")) return { ok: true, given: 0 };
  images = images || (await listImages());
  const res = await mutate((m) => {
    const given = processStarters(m, images);
    return given.length ? { ok: true, given } : { noSave: true, ok: true, given };
  }, "Market: starter cats");
  if (channelId) {
    for (const g of res.given) {
      try {
        const { market } = await readMarket();
        await discord.postMessage(channelId, {
          content: `🎁 **Welcome to the cat market, <@${g.uid}>!** Here's your free starter cat: ${label(market, g.file)} (worth about **${coins(g.value)} coins**). It earns you coins every hour. See it with \`/mycats\`, then grab more from the hourly listings!\n${photoUrl(g.file)}`,
          allowed_mentions: { users: [g.uid] },
        });
      } catch (e) { console.error("could not post a starter cat:", e); }
    }
  }
  return { ok: true, given: res.given.length };
}
export async function deliverStartersSafe(images) {
  try { return await deliverStarters(images); } catch (e) { console.error("starter cats failed:", e); return { ok: false, message: String(e?.message || e) }; }
}

// =====================================================================
// 🗓️ Seasons: the admin panel's "End season" archives the final standings, gives the top 3 a trophy
// role, and wipes the market for a fresh start (badges are kept). Purchased shop roles stay too.
// =====================================================================
const seasonOf = (m) => m.season || { number: 1, startedAt: null, endsAt: null };
export function seasonLine(m, now = clock()) {
  const s = m.season;
  if (!s?.endsAt) return "";
  const end = Date.parse(s.endsAt);
  const day = new Date(end).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Detroit" });
  if (end <= now) return `🏁 **Season ${s.number} is over!** Final results coming soon.\n\n`;
  const days = Math.ceil((end - now) / (24 * HOUR));
  return `🗓️ **Season ${s.number}** ends **${day}** (${days <= 1 ? "last day!" : `in ${days} days`})\n\n`;
}

const MEDAL_EMOJI = ["🥇", "🥈", "🥉"];
export async function endSeason({ confirm, trophyName, nextEndsAt, topN = 3 } = {}) {
  if (confirm !== "END SEASON") return fail('Type END SEASON (in capitals) to confirm.');
  const guild = process.env.GUILD_ID;
  const channelId = process.env.MARKET_CHANNEL_ID;
  const { market: m0 } = await readMarket();
  const S0 = seasonOf(m0);
  const ends = nextEndsAt ? Date.parse(nextEndsAt) : NaN;
  if (nextEndsAt && !(ends > clock())) return fail("The next season's end date has to be in the future.");
  const top = leaderboard(m0, 10).map((t) => ({ uid: t.uid, name: m0.users[t.uid]?.name || "someone", worth: Math.round(t.worth), cats: ownedBy(m0, t.uid).length, income: incomePerHour(m0, t.uid) }));
  const winners = top.slice(0, Math.max(0, Math.min(10, Number(topN) || 0)));
  const name = String(trophyName || `🏆 Season ${S0.number} Top ${winners.length}`).trim().slice(0, 100);
  const notes = [];

  // 1. the trophy role, given to the winners (before anything is wiped, so a Discord problem changes nothing)
  let roleId = null;
  if (guild && winners.length) {
    try {
      const role = await discord.post(`/guilds/${guild}/roles`, { name, color: 0xf5b700, hoist: false, mentionable: false });
      roleId = role.id;
    } catch (e) { return fail(`Couldn't create the trophy role in Discord, nothing was changed: ${e.message}`); }
    for (const w of winners) {
      try { await discord.put(`/guilds/${guild}/members/${w.uid}/roles/${roleId}`); }
      catch (e) { notes.push(`couldn't give the trophy to ${w.name} (did they leave?)`); }
    }
  }

  // 1b. the 1st-place prize role, if one is set up
  const prizes = m0.seasonRewards || null;
  let prizeRoleId = null;
  if (guild && winners[0] && prizes?.roleName) {
    try {
      const role = await discord.post(`/guilds/${guild}/roles`, { name: prizes.roleName, color: prizes.roleColor ? parseInt(prizes.roleColor, 16) : 0xc4623e, hoist: true, mentionable: false });
      prizeRoleId = role.id;
      await discord.put(`/guilds/${guild}/members/${winners[0].uid}/roles/${prizeRoleId}`);
    } catch (e) { notes.push(`couldn't give the 1st-place role (${e.message})`); }
  }
  let prizeImages = [];
  if (prizes?.places?.some((p) => p.tier)) { try { prizeImages = await listImages(); } catch (e) { notes.push("couldn't load photos for the prize cats"); } }
  const prizeLines = [];
  const titleLines = [];

  // 2. archive and wipe
  const closing = [];
  let topCatUid = null;
  const out = await mutate((m) => {
    const S = seasonOf(m);
    const now = clock();
    m.seasons ||= [];
    m.seasons.push({ number: S.number, startedAt: S.startedAt, endedAt: new Date(now).toISOString(), top, trophy: { roleId, name, winners: winners.map((w) => w.uid) } });
    m.hall ||= {};
    // 🏛️ prestige: Season 1's top 10 count too (the first time this runs)
    const before = {};
    for (const uid of Object.keys({ ...m.hall, ...m.users })) before[uid] = prestigeOf(m, uid).title?.title || "";
    if (!m.prestigeS1) {
      for (const t of m.seasons.find((x) => x.number === 1)?.top || []) { const h = (m.hall[t.uid] ||= { name: t.name, badges: {}, trophies: [] }); h.prestige = (h.prestige || 0) + Math.round(t.worth || 0); }
      m.prestigeS1 = true;
    }
    for (const [uid, u] of Object.entries(m.users)) {
      const h = (m.hall[uid] ||= { name: u.name, badges: {}, trophies: [] });
      h.name = u.name || h.name;
      h.badges = { ...h.badges, ...(u.badges || {}) };
      h.prestige = (h.prestige || 0) + Math.max(0, Math.round(netWorth(m, uid)));
    }
    titleLines.length = 0;
    for (const [uid, h] of Object.entries(m.hall)) {
      const t = prestigeOf(m, uid).title;
      if (t && t.title !== before[uid]) titleLines.push(`${t.emoji} <@${uid}> is now a **${t.title}**`);
    }
    winners.forEach((w, i) => {
      const h = (m.hall[w.uid] ||= { name: w.name, badges: {}, trophies: [] });
      h.trophies = [...(h.trophies || []), { season: S.number, place: i + 1 }];
    });
    closing.length = 0;
    if (m.listing?.messageId) closing.push({ channelId: m.listing.channelId || channelId, messageId: m.listing.messageId });
    for (const d of m.drops) if (d.messageId) closing.push({ channelId: d.channelId || channelId, messageId: d.messageId });
    topCatUid = m.topCat?.uid || null;
    const fresh = freshMarket();
    for (const k of ["photos", "ownership", "acquired", "forSale", "users", "swaps", "jailed", "petAt", "treats"]) m[k] = {};
    m.listing = null; m.drops = []; m.respawn = []; m.nextId = fresh.nextId;
    delete m.topCat; delete m.topCatAnnouncedAt; delete m.soldOutAt; delete m.joinDropTimes; delete m.lastWasRespawn;
    m.season = { number: S.number + 1, startedAt: new Date(now).toISOString(), endsAt: Number.isFinite(ends) ? new Date(ends).toISOString() : null };
    // 🏁 head-start prizes for last season's top 3
    prizeLines.length = 0;
    winners.slice(0, 3).forEach((w, i) => {
      const pz = prizes?.places?.[i];
      if (!pz || !(pz.coins || pz.slots || pz.tier)) return;
      const u = ensureUser(m, w.uid, w.name);
      u.coins += pz.coins;
      u.extraSlots = (u.extraSlots || 0) + pz.slots;
      let cat = "";
      if (pz.tier && prizeImages.length) { const g = grantCats(m, prizeImages, w.uid, [pz.tier], `season${S.number}-prize-${i + 1}`, `Season ${S.number} ${["1st", "2nd", "3rd"][i]} place`); if (g.ok && g.files[0]) cat = `${tierByName(pz.tier).emoji} ${aOrAn(pz.tier)} ${pz.tier} cat`; }
      const bits = [pz.coins ? `${coins(pz.coins)} extra coins` : "", pz.slots ? `${pz.slots} extra slot${pz.slots === 1 ? "" : "s"}` : "", cat].filter(Boolean);
      prizeLines.push(`${MEDAL_EMOJI[i]} <@${w.uid}> starts with ${bits.join(", ")}`);
    });
    m.log = [];
    pushLog(m, `🗓️ Season ${m.season.number} started`);
    adminNote(m, `Ended Season ${S.number} (top: ${winners.map((w) => w.name).join(", ") || "nobody"}) and started Season ${m.season.number}`);
    return { ok: true, number: S.number, next: m.season };
  }, "Admin: end the season");

  // 3. tidy up Discord
  if (guild && topCatUid && process.env.TOP_CAT_ROLE_ID) {
    try { await discord.del(`/guilds/${guild}/members/${topCatUid}/roles/${process.env.TOP_CAT_ROLE_ID}`); } catch (e) { notes.push("couldn't remove the Top Cat role"); }
  }
  for (const c of closing) {
    try { await discord.editMessage(c.channelId, c.messageId, { content: "🏁 **Season over.** This cat went back in the box.", components: [], embeds: [], allowed_mentions: { parse: [] } }); } catch (e) { /* already gone */ }
  }
  if (channelId) {
    const day = out.next.endsAt ? new Date(out.next.endsAt).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Detroit" }) : null;
    const podium = winners.map((w, i) => `${MEDAL_EMOJI[i] || `**${i + 1}.**`} <@${w.uid}> with **${coins(w.worth)}**`).join("\n");
    try {
      await discord.postMessage(channelId, {
        content: `🏁 **Season ${out.number} is over!**\n${podium || "_Nobody played._"}\n${roleId ? `The top ${winners.length} get the <@&${roleId}> role forever. 🏆\n` : ""}${prizeRoleId ? `👑 <@${winners[0].uid}> also gets <@&${prizeRoleId}>!\n` : ""}${prizeLines.length ? `\n🎁 **Head start for Season ${out.next.number}:**\n${prizeLines.join("\n")}\n` : ""}${titleLines.length ? `\n🏛️ **New prestige titles** (they're forever):\n${titleLines.slice(0, 15).join("\n")}\n` : ""}\n` +
          `🗓️ **Season ${out.next.number} starts NOW**${day ? ` and ends **${day}**` : ""}. Everyone starts fresh with ${coins(cfg(m0).START_COINS)} coins and gets a **free starter cat** on their first command. Your badges are kept. Good luck! 🐱`,
        allowed_mentions: { users: winners.map((w) => w.uid) },
      });
    } catch (e) { notes.push("couldn't post the announcement"); }
  }
  await refreshBoardSafe();
  return { ok: true, message: `Season ${out.number} ended and Season ${out.next.number} started.${roleId ? ` Trophy role "${name}" given to ${winners.length - notes.filter((n) => n.startsWith("couldn't give")).length} player(s).` : ""}${notes.length ? " Problems: " + notes.join("; ") + "." : ""}` };
}

// =====================================================================
// 👑 Role shop: roles the admin panel creates (name + price), bought with /roles. Coins spent are gone.
// =====================================================================
export async function adminAddShopRole({ name, price, color, hoist } = {}) {
  const guild = process.env.GUILD_ID;
  if (!guild) return fail("Add GUILD_ID in Vercel first (then redeploy).");
  name = String(name || "").trim();
  if (!name || name.length > 100) return fail("Give the role a name (up to 100 characters).");
  const n = Number(price);
  if (!Number.isInteger(n) || n < 1) return fail("The price must be a whole number of coins, 1 or more.");
  let c = 0;
  if (color) { const x = String(color).replace("#", ""); if (!/^[0-9a-f]{6}$/i.test(x)) return fail("Color must look like #f5b700."); c = parseInt(x, 16); }
  const { market } = await readMarket();
  if ((market.roleShop || []).length >= 20) return fail("The shop holds up to 20 roles.");
  if ((market.roleShop || []).some((r) => r.name.toLowerCase() === name.toLowerCase())) return fail("There's already a shop role with that name.");
  let role;
  try { role = await discord.post(`/guilds/${guild}/roles`, { name, color: c, hoist: !!hoist, mentionable: false }); }
  catch (e) { return fail(`Discord wouldn't make the role: ${e.message}`); }
  return mutate((m) => {
    m.roleShop ||= [];
    m.roleShop.push({ roleId: role.id, name, price: n, color: c, at: new Date(clock()).toISOString() });
    adminNote(m, `Added the role "${name}" to the shop for ${coins(n)} coins`);
    return { ok: true, message: `"${name}" is in the shop for ${coins(n)} coins. Players buy it with /roles.` };
  }, "Admin: add a shop role");
}
export function adminShopRolePrice(m, roleId, price) {
  const r = (m.roleShop || []).find((x) => x.roleId === roleId);
  if (!r) return fail("That role isn't in the shop.");
  const n = Number(price);
  if (!Number.isInteger(n) || n < 1) return fail("The price must be a whole number of coins, 1 or more.");
  r.price = n;
  adminNote(m, `"${r.name}" now costs ${coins(n)} coins`);
  return { ok: true, message: `"${r.name}" now costs ${coins(n)} coins.` };
}
export function adminRemoveShopRole(m, roleId) {
  const r = (m.roleShop || []).find((x) => x.roleId === roleId);
  if (!r) return fail("That role isn't in the shop.");
  m.roleShop = m.roleShop.filter((x) => x.roleId !== roleId);
  adminNote(m, `Took "${r.name}" out of the shop`);
  return { ok: true, message: `"${r.name}" is out of the shop. People who bought it keep it (delete the role in Discord to take it away).` };
}

// What /roles shows. `have` = the role ids the player already has in Discord.
export function rolesView(m, uid, have = []) {
  const shop = m.roleShop || [];
  const wallet = m.users[uid]?.coins ?? cfg(m).START_COINS;
  if (!shop.length) return { content: "👑 The role shop is empty right now. Check back soon!", components: [] };
  const owned = new Set(have);
  const lines = shop.map((r) => `${owned.has(r.roleId) ? "✅" : "👑"} <@&${r.roleId}> · **${coins(r.price)} coins**${owned.has(r.roleId) ? " · yours" : ""}`);
  const buttons = shop.filter((r) => !owned.has(r.roleId)).slice(0, 25).map((r) => ({ type: 2, style: wallet >= r.price ? 3 : 2, label: `${r.name}`.slice(0, 70), emoji: { name: "👑" }, custom_id: `role:buy:${r.roleId}`, disabled: wallet < r.price }));
  const rows = [];
  for (let k = 0; k < buttons.length; k += 5) rows.push({ type: 1, components: buttons.slice(k, k + 5) });
  return {
    content: `👑 **Role Shop** · you have **${coins(wallet)} coins**\nRoles show next to your name for the whole server. Coins you spend here are gone for good.\n\n${lines.join("\n")}`,
    components: rows,
    allowed_mentions: { parse: [] },
  };
}

// Pays for a role (the role itself is added in Discord right after; refunded if that fails)
export function buyRole(m, user, roleId, have = []) {
  if (m.paused) return fail(PAUSED_MSG);
  const r = (m.roleShop || []).find((x) => x.roleId === roleId);
  if (!r) return fail("That role isn't in the shop anymore.");
  if (have.includes(roleId)) return fail(`You already have **${r.name}**.`);
  const u = ensureUser(m, user.id, user.name);
  const paidAt = Date.parse(u.rolePaid?.[roleId] || "");
  if (s3On(m) && Number.isFinite(paidAt) && clock() - paidAt < 10 * 60000) return fail(`You just bought **${r.name}**. Discord can take a moment to show it.`);
  if (u.coins < r.price) return fail(`**${r.name}** costs **${coins(r.price)} coins** but you have **${coins(u.coins)}**.`);
  u.coins -= r.price;
  (u.rolePaid ||= {})[roleId] = new Date(clock()).toISOString();
  bump(u, "rolesBought");
  pushLog(m, `👑 ${user.name} bought the ${r.name} role`);
  return { ok: true, role: r, message: `👑 <@${user.id}> bought the <@&${r.roleId}> role for **${coins(r.price)} coins**!` };
}
export async function giveShopRole(user, out) {
  const guild = process.env.GUILD_ID;
  try { await discord.put(`/guilds/${guild}/members/${user.id}/roles/${out.role.roleId}`); return true; }
  catch (e) {
    console.error("could not give a bought role:", e);
    await mutate((m) => { const u = m.users[user.id]; if (!u) return { noSave: true }; u.coins += out.role.price; if (u.rolePaid) delete u.rolePaid[out.role.roleId]; return { ok: true }; }, "Market: refund a role");
    return false;
  }
}

// =====================================================================
// 💎 The Ultra code: an extra secret, on top of the admin key, for spawning Ultra cats.
// market.json is public, so only a salted scrypt hash of it is kept there.
// =====================================================================
const hashCode = (code, salt) => crypto.scryptSync(String(code), salt, 32).toString("hex");
export function ultraCodeOk(m, code) {
  const u = m.ultraCode;
  if (!u || typeof code !== "string" || !code) return false;
  const a = Buffer.from(hashCode(code, u.salt), "hex"), b = Buffer.from(u.hash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export function adminSetUltraCode(m, code, oldCode) {
  code = String(code || "");
  if (code.length < 6 || code.length > 100) return fail("The Ultra/Godly code must be 6 to 100 characters.");
  if (m.ultraCode && !ultraCodeOk(m, oldCode)) return fail("To change the Ultra/Godly code, type the current one first.");
  const had = !!m.ultraCode;
  const salt = crypto.randomBytes(16).toString("hex");
  m.ultraCode = { salt, hash: hashCode(code, salt), at: new Date(clock()).toISOString() };
  adminNote(m, had ? "Ultra code changed" : "Ultra code set");
  return { ok: true, message: "Ultra/Godly code saved. You'll need it every time you spawn an Ultra or Godly cat." };
}

// =====================================================================
// 🌐 Other servers: /setup lets another server's admins get the hourly cat photo in a channel of theirs.
// The cat market itself stays in the home server (GUILD_ID); other servers are pointed to it.
// =====================================================================
export const MAX_SERVERS = 50;
const FAILS_BEFORE_REMOVAL = 3;   // a server whose channel stops working (bot kicked, channel deleted) is dropped
const PHOTO_LINES = [
  "🐱 **Hourly cat photo!**",
  "🐱 **Your hourly cat has arrived!**",
  "🐾 **Cat delivery!** Right on the hour.",
  "😺 **It's cat o'clock!**",
  "🐈 **A wild cat appears!**",
];

// A permanent invite to the home server (made once by the bot, then remembered)
export async function homeInvite() {
  const { market } = await readMarket();
  if (market.homeInvite) return `https://discord.gg/${market.homeInvite}`;
  const ch = process.env.INVITE_CHANNEL_ID || process.env.MARKET_CHANNEL_ID;
  if (!ch) return null;
  try {
    const inv = await discord.post(`/channels/${ch}/invites`, { max_age: 0, max_uses: 0, unique: false });
    if (!inv?.code) return null;
    await mutate((m) => { if (m.homeInvite) return { noSave: true }; m.homeInvite = inv.code; return { ok: true }; }, "Market: remember the home invite");
    return `https://discord.gg/${inv.code}`;
  } catch (e) { console.error("could not make a home invite:", e); return null; }
}
const joinLine = (invite) => `-# 😺 Want to collect, trade and fuse cats? The cat market lives in our main server${invite ? `: ${invite}` : "."}`;

// (no ad under every photo: the invite is in the /setup hello and in the reply to market commands)
export function serverPhotoBody(file, pingRoleId = null) {
  return { content: `${pingRoleId ? `<@&${pingRoleId}> ` : ""}${PHOTO_LINES[Math.floor(rng() * PHOTO_LINES.length)]}\n${photoUrl(file)}`, allowed_mentions: pingRoleId ? { roles: [pingRoleId] } : { parse: [] } };
}

// What other servers get when they use a market command
export function awayBody(name, invite) {
  return {
    content: `🐱 The cat market (\`/${name}\` and the rest) lives in our main server, where cats drop every hour for people to claim, trade and fuse.${invite ? `\n👉 Join here: ${invite}` : ""}\n_Here you can use \`/fatcat\` for a random cat, and admins can use \`/setup\` to get an hourly cat photo._`,
    allowed_mentions: { parse: [] },
  };
}

// /setup channel:#x (an admin of that server). Makes a "🐱 Cat pings" role (unless pings:False) and posts a
// hello with a button to get it, so their members can opt in to a ping with every hourly cat. The hello also
// catches a channel the bot can't write to right away, instead of failing silently every hour.
export const PING_ROLE_NAME = "🐱 Cat pings";
export const CHANNEL_NAME = "🐱hourly-cats";
// Discord permission bits the bot uses in other servers
const P = { VIEW: 0x400n, SEND: 0x800n, EMBED: 0x4000n, HISTORY: 0x10000n, MANAGE_CHANNELS: 0x10n, MANAGE_ROLES: 0x10000000n, ADMIN: 0x8n };
const BOT_CHANNEL_ALLOW = P.VIEW | P.SEND | P.EMBED | P.HISTORY;
export const INVITE_PERMS = BOT_CHANNEL_ALLOW | P.MANAGE_CHANNELS | P.MANAGE_ROLES;   // = 268520464
export const inviteLink = (appId) => `https://discord.com/oauth2/authorize?client_id=${appId}&scope=bot+applications.commands&permissions=${INVITE_PERMS}`;
const MOD_PERMS = P.ADMIN | 0x20n | P.MANAGE_CHANNELS | 0x2000n | 0x10000000000n | 0x2n | 0x4n;   // admin, manage server/channels/messages, timeout, kick, ban
let botUserId = null;
async function botId() { if (!botUserId) botUserId = (await discord.get("/users/@me"))?.id || null; return botUserId; }

// The bot's server-wide permissions (its roles + @everyone), as a number; null if Discord won't say.
// (The permissions Discord sends with a command are only for the channel it was typed in, so a
// channel the bot can't see would wrongly look like "no View Channel" for the whole server.)
export async function botGuildPerms(guildId) {
  try {
    const me = await botId();
    const [roles, member] = await Promise.all([discord.get(`/guilds/${guildId}/roles`), discord.get(`/guilds/${guildId}/members/${me}`)]);
    if (!Array.isArray(roles) || !Array.isArray(member?.roles)) return null;
    let p = 0n;
    for (const r of roles) if (r.id === guildId || member.roles.includes(r.id)) p |= BigInt(r.permissions || 0);
    return String(p);
  } catch (e) { return null; }
}

// What /setup is missing, from the bot's server-wide permissions (null = can't tell)
export function missingSetupPerms(appPermissions, { makeChannel, pings }) {
  if (appPermissions === undefined || appPermissions === null || appPermissions === "") return null;
  let have; try { have = BigInt(appPermissions); } catch (e) { return null; }
  if (have & P.ADMIN) return [];
  const need = [["View Channels", P.VIEW], ["Send Messages", P.SEND], ["Embed Links", P.EMBED]];
  if (makeChannel) need.push(["Manage Channels", P.MANAGE_CHANNELS]);
  if (pings) need.push(["Manage Roles", P.MANAGE_ROLES]);
  return need.filter(([, bit]) => !(have & bit)).map(([name]) => name);
}
const pingButton = (roleId) => ({ type: 1, components: [{ type: 2, style: 1, label: "Ping me for every cat", emoji: { name: "🔔" }, custom_id: `rr:${roleId}` }] });

// Deletes the ping role and its button message the bot made in a server (best effort)
export async function removeServerPings(guildId, s) {
  if (!s) return;
  if (s.pingRoleId) { try { await discord.del(`/guilds/${guildId}/roles/${s.pingRoleId}`); } catch (e) { /* already gone, or no permission */ } }
  if (s.helloId && s.channelId) { try { await discord.editMessage(s.channelId, s.helloId, { components: [] }); } catch (e) { /* message gone */ } }
}

export async function setupServer({ guildId, guildName, channelId, user, pings = true, parentId = null, appId = null }) {
  if (!guildId) return fail("Use this in a server.");
  const { market } = await readMarket();
  const already = market.servers?.[guildId];
  if (!already && Object.keys(market.servers || {}).length >= MAX_SERVERS) return fail("The bot is already posting in as many servers as it can right now. Sorry!");
  const invite = await homeInvite();
  const relink = appId ? `\nRe-add me with this link to fix it (it keeps everything, it just updates my permissions): ${inviteLink(appId)}` : "";
  let roles = [];
  try { const r = await discord.get(`/guilds/${guildId}/roles`); roles = Array.isArray(r) ? r : []; } catch (e) { roles = []; }
  const me = await botId().catch(() => null);

  // no channel picked: make one that everyone can read but only the bot and mods can post in
  let madeChannel = null;
  if (!channelId) {
    const mods = roles.filter((r) => r.id !== guildId && !r.managed && (() => { try { return (BigInt(r.permissions || 0) & MOD_PERMS) !== 0n; } catch (e) { return false; } })());
    const overwrites = [
      { id: guildId, type: 0, allow: String(P.VIEW | P.HISTORY), deny: String(P.SEND) },
      ...(me ? [{ id: me, type: 1, allow: String(BOT_CHANNEL_ALLOW), deny: "0" }] : []),
      ...mods.map((r) => ({ id: r.id, type: 0, allow: String(P.SEND), deny: "0" })),
    ];
    try {
      const ch = await discord.post(`/guilds/${guildId}/channels`, { name: CHANNEL_NAME, type: 0, topic: "🐱 A new cat every hour. Tap the 🔔 button in the first message to get pinged.", permission_overwrites: overwrites, ...(parentId ? { parent_id: parentId } : {}) });
      if (!ch?.id) return fail("Discord didn't make the channel. Try again in a moment, or pick one yourself: `/setup channel:#your-channel`.");
      channelId = ch.id; madeChannel = ch.id;
    } catch (e) {
      return fail(/\((403|50013)\)/.test(e.message) || /Missing Permissions/.test(e.message)
        ? `I couldn't make a channel: I need **Manage Channels** and **Manage Roles**.${relink}\nOr pick a channel yourself: \`/setup channel:#your-channel\`.`
        : `I couldn't make a channel: ${e.message}`);
    }
  } else if (me) {
    // a channel they picked: let myself in, so the channel's own settings can't block me
    try { await discord.put(`/channels/${channelId}/permissions/${me}`, { type: 1, allow: String(BOT_CHANNEL_ALLOW), deny: "0" }); } catch (e) { /* needs Manage Roles; the hello below still tests it */ }
  }

  // the ping role: reuse the one made last time if it still exists, else make it
  let roleId = null, roleNote = "", made = false;
  if (pings) {
    try {
      roleId = already?.pingRoleId && roles.some((r) => r.id === already.pingRoleId) ? already.pingRoleId : null;
      if (!roleId) {
        const r = await discord.post(`/guilds/${guildId}/roles`, { name: PING_ROLE_NAME, permissions: "0", mentionable: true, color: 0xf5b700 });
        roleId = r.id; made = true;
      }
    } catch (e) {
      roleNote = /\(403\)/.test(e.message)
        ? `\n⚠️ I couldn't make the ping role: I need the **Manage Roles** permission.${relink || " (Server Settings → Roles → my role.)"} Then run \`/setup\` again.`
        : "\n⚠️ I couldn't make the ping role this time. Run `/setup` again to retry.";
      roleId = null;
    }
  } else if (already?.pingRoleId) {
    await removeServerPings(guildId, already);   // pings:False on a server that had them: tidy up
  }

  let hello;
  try {
    hello = await discord.postMessage(channelId, {
      content: `✅ **Hourly cat photos are set up!** A new cat lands in this channel every hour. 🐱` +
        (roleId ? `\n🔔 Want a ping for every cat? Tap the button to get <@&${roleId}> (tap again to stop).` : "") +
        `\n${joinLine(invite)}`,
      components: roleId ? [pingButton(roleId)] : [],
      allowed_mentions: { parse: [] },
    });
  } catch (e) {
    if (made) { try { await discord.del(`/guilds/${guildId}/roles/${roleId}`); } catch (e2) { /* best effort */ } }
    if (madeChannel) { try { await discord.del(`/channels/${madeChannel}`); } catch (e2) { /* best effort */ } }
    if (/\((403|404)\)/.test(e.message)) return fail(`I can't post in <#${channelId}>. Give me **View Channel**, **Send Messages** and **Embed Links** there, then run \`/setup\` again.${relink}`);
    throw e;
  }
  if (already?.helloId && already.channelId && pings) { try { await discord.editMessage(already.channelId, already.helloId, { components: [] }); } catch (e) { /* old hello gone */ } }
  return mutate((m) => {
    m.servers ||= {};
    m.servers[guildId] = { channelId, name: String(guildName || m.servers[guildId]?.name || guildId).slice(0, 100), by: user.id, at: new Date(clock()).toISOString(), fails: 0, helloId: hello?.id || null, ...(roleId ? { pingRoleId: roleId } : {}), ...(madeChannel ? { madeChannel: true } : {}) };
    adminNote(m, `🌐 ${user.name} set up hourly photos in ${m.servers[guildId].name} (<#${channelId}>)${roleId ? " with a ping role" : ""}`);
    return { ok: true, message: `✅ Done! ${madeChannel ? `I made <#${channelId}>: everyone can read it, only mods and I can post there. ` : ""}An hourly cat photo will be posted in <#${channelId}>.${roleId ? ` People can tap the 🔔 button there to get <@&${roleId}> and be pinged for every cat.` : pings ? "" : " (No ping role.)"}${roleNote}\nUse \`/setup turn_off:True\` to stop.` };
  }, "Market: a server sets up hourly photos");
}
export function stopServer(m, guildId, who = "an admin") {
  const s = m.servers?.[guildId];
  if (!s) return fail("Hourly cat photos aren't set up in this server.");
  delete m.servers[guildId];
  adminNote(m, `🌐 ${who} turned off hourly photos in ${s.name}`);
  return { ok: true, removed: s, message: `🛑 Hourly cat photos are turned off here.${s.pingRoleId ? " I removed the ping role I made." : ""}${s.madeChannel ? ` I left <#${s.channelId}> in case you want to keep it; delete it whenever you like.` : ""} Run \`/setup\` to bring them back.` };
}

// Every hour (from /api/tick): one random photo to each set-up server. Works even while the market is paused.
export async function postServerPhotos(images = null) {
  const { market } = await readMarket();
  const list = Object.entries(market.servers || {}).filter(([g]) => g !== process.env.GUILD_ID);
  if (!list.length) return { ok: true, posted: 0 };
  images = (images || (await listImages())).filter((f) => f.length <= 200);
  if (!images.length) return { ok: false, message: "no photos" };
  const result = {};
  for (const [g, s] of list) {
    try { await discord.postMessage(s.channelId, serverPhotoBody(images[Math.floor(rng() * images.length)], s.pingRoleId)); result[g] = "ok"; }
    catch (e) { console.error(`hourly photo for server ${g} failed:`, e.message); result[g] = /\((403|404)\)/.test(e.message) ? "gone" : "error"; }
  }
  const changed = list.some(([g, s]) => (result[g] === "gone") || (result[g] === "ok" && s.fails));
  let removed = [];
  if (changed) {
    await mutate((m) => {
      removed = [];
      for (const [g, r] of Object.entries(result)) {
        const s = m.servers?.[g];
        if (!s) continue;
        if (r === "ok") s.fails = 0;
        if (r === "gone" && ++s.fails >= FAILS_BEFORE_REMOVAL) { removed.push(s.name); delete m.servers[g]; adminNote(m, `🌐 Stopped hourly photos in ${s.name}: its channel stopped working (bot removed?)`); }
      }
      return { ok: true };
    }, "Market: hourly photos for other servers");
  }
  return { ok: true, posted: Object.values(result).filter((r) => r === "ok").length, failed: Object.values(result).filter((r) => r !== "ok").length, removed };
}
export async function postServerPhotosSafe(images) {
  try { return await postServerPhotos(images); } catch (e) { console.error("other servers' photos failed:", e); return { ok: false, message: String(e?.message || e) }; }
}

// =====================================================================
// 🎭 Role buttons (the bot can't see reactions, so these are buttons): the admin panel posts a message
// with up to 25 buttons; tapping one gives you that role, tapping again takes it away.
// Only roles on a posted panel can be toggled, and never roles with moderator/admin powers.
// =====================================================================
const RISKY_PERMS = 0x8n | 0x2n | 0x4n | 0x10n | 0x20n | 0x2000n | 0x20000n | 0x400000n | 0x800000n | 0x1000000n | 0x8000000n | 0x10000000n | 0x20000000n | 0x40000000n | 0x10000000000n;
const roleIsRisky = (r) => { try { return (BigInt(r.permissions || 0) & RISKY_PERMS) !== 0n; } catch (e) { return true; } };

// The roles and channels the admin panel can offer, with a reason for any role that can't be used
export async function rolePanelOptions() {
  const g = process.env.GUILD_ID;
  if (!g) return fail("Add GUILD_ID in Vercel first (then redeploy).");
  const [roles, channels, me] = await Promise.all([discord.get(`/guilds/${g}/roles`), discord.get(`/guilds/${g}/channels`), discord.get("/users/@me")]);
  const mine = me?.id ? await discord.get(`/guilds/${g}/members/${me.id}`).catch(() => null) : null;
  const top = Math.max(0, ...(roles || []).filter((r) => mine?.roles?.includes(r.id)).map((r) => r.position));
  return {
    ok: true,
    roles: (roles || []).filter((r) => r.id !== g).sort((a, b) => b.position - a.position).map((r) => ({
      id: r.id, name: r.name, color: r.color,
      blocked: r.managed ? "belongs to a bot or integration" : roleIsRisky(r) ? "has moderator/admin powers" : r.position >= top ? "is above the bot's role (drag the bot's role higher in Server Settings → Roles)" : null,
    })),
    channels: (channels || []).filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position).map((c) => ({ id: c.id, name: c.name })),
  };
}

function rolePanelBody(panel, rolesById = {}) {
  const lines = panel.buttons.map((b) => `${b.emoji ? b.emoji + " " : ""}**${b.label}** → <@&${b.roleId}>`).join("\n");
  const rows = [];
  for (let k = 0; k < panel.buttons.length; k += 5) {
    rows.push({ type: 1, components: panel.buttons.slice(k, k + 5).map((b) => ({ type: 2, style: 2, label: b.label.slice(0, 80), custom_id: `rr:${b.roleId}`, ...(b.emoji ? { emoji: { name: b.emoji } } : {}) })) });
  }
  return {
    embeds: [{ title: panel.title.slice(0, 256), description: `${panel.text ? panel.text.slice(0, 1500) + "\n\n" : ""}${lines}\n\n_Tap a button to get the role, tap it again to remove it._`, color: 0xf5b700 }],
    components: rows,
    allowed_mentions: { parse: [] },
  };
}

export async function adminPostRolePanel({ channelId, title, text, buttons } = {}) {
  const g = process.env.GUILD_ID;
  if (!g) return fail("Add GUILD_ID in Vercel first (then redeploy).");
  title = String(title || "").trim();
  if (!title || title.length > 200) return fail("Give the message a title (up to 200 characters).");
  if (!Array.isArray(buttons) || !buttons.length) return fail("Add at least one button.");
  if (buttons.length > 25) return fail("A message can hold up to 25 buttons.");
  const opts = await rolePanelOptions();
  if (!opts.ok) return opts;
  if (!opts.channels.some((c) => c.id === channelId)) return fail("Pick a text channel in your server.");
  const roleById = Object.fromEntries(opts.roles.map((r) => [r.id, r]));
  const clean = [];
  for (const b of buttons) {
    const r = roleById[String(b?.roleId || "")];
    if (!r) return fail("One of the buttons has no role picked.");
    if (r.blocked) return fail(`"${r.name}" can't be used: it ${r.blocked}.`);
    if (clean.some((x) => x.roleId === r.id)) return fail(`"${r.name}" is on two buttons.`);
    const label = String(b.label || r.name).trim().slice(0, 80);
    const emoji = String(b.emoji || "").trim().slice(0, 8);
    clean.push({ roleId: r.id, label, ...(emoji ? { emoji } : {}) });
  }
  const panel = { channelId, title, text: String(text || "").trim().slice(0, 1500), buttons: clean };
  let msg;
  try { msg = await discord.postMessage(channelId, rolePanelBody(panel)); }
  catch (e) { return fail(/\((403|404)\)/.test(e.message) ? "I can't post in that channel. Give me View Channel, Send Messages and Embed Links there." : `Discord said no: ${e.message}`); }
  return mutate((m) => {
    m.rolePanels ||= {};
    m.rolePanels[msg.id] = { ...panel, at: new Date(clock()).toISOString() };
    adminNote(m, `🎭 Posted role buttons "${title}" (${clean.length} role${clean.length === 1 ? "" : "s"})`);
    return { ok: true, message: `Posted "${title}" with ${clean.length} button${clean.length === 1 ? "" : "s"}.` };
  }, "Admin: post role buttons");
}

export async function adminDeleteRolePanel(messageId) {
  const { market } = await readMarket();
  const p = market.rolePanels?.[messageId];
  if (!p) return fail("That role message isn't on the list anymore.");
  try { await discord.deleteMessage(p.channelId, messageId); } catch (e) { if (!/\(404\)/.test(e.message)) return fail(`Couldn't delete the message: ${e.message}`); }
  return mutate((m) => {
    if (!m.rolePanels?.[messageId]) return { noSave: true, ok: true, message: "Already gone." };
    delete m.rolePanels[messageId];
    adminNote(m, `🎭 Deleted role buttons "${p.title}"`);
    return { ok: true, message: `Deleted "${p.title}". People keep roles they already picked.` };
  }, "Admin: delete role buttons");
}

// A button tap: works only for roles on a posted panel, only in the home server
export async function toggleRole(guildId, user, roleId, have = []) {
  const home = process.env.GUILD_ID;
  const { market } = await readMarket();
  let label, g;
  if (home && guildId === home) {
    const panel = Object.values(market.rolePanels || {}).find((p) => p.buttons.some((b) => b.roleId === roleId));
    if (!panel) return fail("This button isn't active anymore.");
    label = panel.buttons.find((b) => b.roleId === roleId).label; g = home;
  } else {
    // another server: only the 🐱 Cat pings role that /setup made there
    if (!guildId || market.servers?.[guildId]?.pingRoleId !== roleId) return fail("This button isn't active anymore.");
    label = "Cat pings"; g = guildId;
  }
  const path = `/guilds/${g}/members/${user.id}/roles/${roleId}`;
  try {
    if (have.includes(roleId)) { await discord.del(path); return { ok: true, message: `➖ Removed **${label}** (<@&${roleId}>).` }; }
    await discord.put(path);
    return { ok: true, message: `✅ You now have **${label}** (<@&${roleId}>). Tap again to remove it.` };
  } catch (e) {
    console.error("role button failed:", e);
    return fail(/\(403\)/.test(e.message) ? "I'm not allowed to give that role (an admin needs to move my role above it)." : "Something went wrong, try again in a moment.");
  }
}

// =====================================================================
// 🎄 Scheduled events: steps the bot runs by itself at set times (checked every 5 minutes by
// /api/members and every hour by the tick). Each step runs once; a step that's more than 15 minutes
// late is skipped, so a drop never shows up hours after its party.
// =====================================================================
export const EVENTS = [
  {
    id: "xmas2026",
    perPerson: 2,   // party drops one person can claim
    steps: [
      { at: "2026-12-25T16:00:00Z", until: "2026-12-25T23:55:00Z", kind: "post", text:
        "🎄 **Merry Christmas from the cat market!** 🎁\nTonight at **7 PM** (Eastern), Santa drops by: **everyone who plays gets a present**, then a cat drops here **every 5 minutes until 8 PM**, with ✨ Goldens and 🟣 Legendaries, and a 💎 **grand finale at 8**.\nYou can grab up to **2** party cats each, so everyone gets a shot. Watch out, a few of them might not be what they seem... 😈\n_(And don't miss the free ✨ Golden Christmas gift at 6 PM!)_" },
      { at: "2026-12-26T00:00:00Z", until: "2026-12-26T00:30:00Z", kind: "gift", coins: 250000, text:
        "🎅 **Ho ho ho! The Christmas drop party starts NOW!**\n🎁 Santa just gave all **{n}** players **250,000 coins** and a 🎄 Christmas cat with its own free slot. Check `/mycats`!\nA cat drops here every 5 minutes until 8 PM. Max 2 party cats each. Good luck! 🐱" },
      { at: "2026-12-26T00:05:00Z", kind: "drop", tier: "Legendary" },
      { at: "2026-12-26T00:10:00Z", kind: "drop", tier: "Golden" },
      { at: "2026-12-26T00:15:00Z", kind: "drop", tier: "Legendary" },
      { at: "2026-12-26T00:20:00Z", kind: "troll", tier: "Ultra", mode: "common" },
      { at: "2026-12-26T00:25:00Z", kind: "drop", tier: "Golden" },
      { at: "2026-12-26T00:30:00Z", kind: "drop", tier: "Legendary" },
      { at: "2026-12-26T00:35:00Z", kind: "troll", tier: "Golden", mode: "vanish" },
      { at: "2026-12-26T00:40:00Z", kind: "drop", tier: "Golden" },
      { at: "2026-12-26T00:45:00Z", kind: "drop", tier: "Legendary" },
      { at: "2026-12-26T00:50:00Z", kind: "troll", tier: "Ultra", mode: "vanish" },
      { at: "2026-12-26T00:55:00Z", kind: "drop", tier: "Golden" },
      { at: "2026-12-26T01:00:00Z", kind: "drop", tier: "Ultra", headline: "Grand finale" },
      { at: "2026-12-26T01:05:00Z", until: "2026-12-26T02:00:00Z", kind: "post", text: "🎄 **That's a wrap!** Thanks for coming to the Christmas drop party. Merry Christmas, everyone! 🐱🎁" },
    ],
  },
  // 🎁 Hayato boosted the server twice (Dec 25 2026). Undo from the admin panel: Safety → Gifts.
  {
    id: "gift-hayato-boosts",
    steps: [{ at: "2026-12-26T03:00:00Z", until: "2026-12-29T05:00:00Z", kind: "grant", uid: "1322382727579959340", tiers: ["Ultra", "Golden", "Legendary", "Legendary"], why: "boosted the server twice" }],
  },
  // 🎁 Larped boosted the server too (Dec 26 2026). Undo: admin panel → Safety → Gifts.
  {
    id: "gift-larped-boost",
    steps: [{ at: "2026-12-26T21:30:00Z", until: "2026-12-29T22:00:00Z", kind: "grant", uid: "1439776289795080233", tiers: ["Ultra", "Golden"], why: "boosted the server" }],
  },
  // 📊 Season 2's claims up to Dec 29 (counted from the save history; the bot counts every claim itself from now on)
  { id: "backfill-claims-s2", steps: [{ at: "2026-12-29T18:00:00Z", until: "2027-01-03T04:59:00Z", kind: "backfill", claims: {"1439776289795080233": 83, "1364738258881220712": 77, "1513769023894982658": 76, "1240469379414622300": 71, "1322382727579959340": 64, "1180613742128537621": 56, "1168525748085198848": 41, "985177485975126027": 26, "1359297552884826233": 17, "1507535105034293328": 4, "1497339907839103177": 1, "1527823145426489434": 1, "1459312147246092408": 1, "1457688485992464419": 1, "672949506458779658": 1} }] },
  // 🎆 New Year drop party, Dec 31 2026 (Eastern). Countdown drops 11-11:55 PM, then at midnight:
  // presents for everyone, 3 Ultras at once and a fake 👑 Godly (it turns into a Common). No real Godly.
  {
    id: "ny2027",
    perPerson: 3,
    headline: "🎆 Countdown drop",
    steps: [
      { at: "2026-12-31T20:00:00Z", until: "2027-01-01T03:55:00Z", kind: "post", text:
        "🎆 **New Year's Eve drop party tonight!** 🥳\n⏳ **Countdown drops** start <t:1798776000:t> (<t:1798776000:R>): a cat drops here **every 5 minutes**, and they get **rarer the closer we get to midnight**.\n🎇 **At midnight** (<t:1798779600:t>): **everyone who plays gets a present**, and **3 💎 Ultras** drop at the same time. First come, first served!\nYou can grab up to **3** party cats each. Anyone who claims one gets the new 🎆 **Rang in 2027** badge, which you keep forever (even after the season ends).\nAnd watch out, not every drop is what it seems... 😈" },
      { at: "2027-01-01T04:00:00Z", until: "2027-01-01T04:15:00Z", kind: "post", text: "⏳ **The New Year countdown starts NOW!** A cat drops here every 5 minutes until midnight, rarer as we get closer. Max 3 party cats each. Go go go! 🎆" },
      { at: "2027-01-01T04:00:00Z", kind: "drop", tier: "Rare" },
      { at: "2027-01-01T04:05:00Z", kind: "drop", tier: "Legendary" },
      { at: "2027-01-01T04:10:00Z", kind: "troll", tier: "Golden", mode: "vanish" },
      { at: "2027-01-01T04:15:00Z", kind: "drop", tier: "Rare" },
      { at: "2027-01-01T04:20:00Z", kind: "drop", tier: "Legendary" },
      { at: "2027-01-01T04:25:00Z", kind: "drop", tier: "Legendary" },
      { at: "2027-01-01T04:30:00Z", kind: "troll", tier: "Ultra", mode: "common" },
      { at: "2027-01-01T04:35:00Z", kind: "drop", tier: "Legendary" },
      { at: "2027-01-01T04:40:00Z", kind: "drop", tier: "Golden" },
      { at: "2027-01-01T04:45:00Z", kind: "drop", tier: "Golden" },
      { at: "2027-01-01T04:50:00Z", kind: "drop", tier: "Golden" },
      { at: "2027-01-01T04:55:00Z", kind: "post", text: "⏳ **5 minutes to midnight!** Last countdown drop coming up, then presents and 💎 Ultras at **12:00**. Get ready! 🎆" },
      { at: "2027-01-01T04:55:00Z", kind: "drop", tier: "Golden" },
      { at: "2027-01-01T05:00:00Z", until: "2027-01-01T05:30:00Z", kind: "gift", coins: 250000, newYear: 2027, text:
        "🎆🎆🎆 **HAPPY NEW YEAR!** 🎆🎆🎆\n🎁 All **{n}** players just got **250,000 coins** and a 🎆 New Year cat with its own free slot. Check `/mycats`!\n💎 **3 Ultras are dropping right now.** GO!" },
      { at: "2027-01-01T05:00:00Z", kind: "drop", tier: "Ultra", headline: "🎇 Midnight Ultra" },
      { at: "2027-01-01T05:00:00Z", kind: "drop", tier: "Ultra", headline: "🎇 Midnight Ultra" },
      { at: "2027-01-01T05:00:00Z", kind: "drop", tier: "Ultra", headline: "🎇 Midnight Ultra" },
      { at: "2027-01-01T05:00:00Z", kind: "troll", tier: "Godly", mode: "common", headline: "🎇 Midnight surprise" },
      { at: "2027-01-01T05:05:00Z", until: "2027-01-01T06:00:00Z", kind: "post", text: "🥂 **That's a wrap!** Thanks for ringing in 2027 with the cat market. Happy New Year, everyone! 🐱🎆\n_The season ends <t:1798952340:R>, so make it count._" },
    ],
  },
];

// 🎁 Every player gets coins and a 🎄 Christmas cat (Rare 60%, Legendary 30%, Golden 10%) with a free slot
const GIFT_TIERS = [[0.6, "Rare"], [0.3, "Legendary"], [0.1, "Golden"]];
export function giftEveryone(m, images, coinsEach, year, newYear = false, party = null) {
  const taken = new Set([m.listing?.photo, ...m.drops.map((d) => d.photo)].filter(Boolean));
  const out = [];
  for (const [uid, u] of Object.entries(m.users)) {
    u.coins += coinsEach;
    const file = party && !party.cat ? null : freshCat(m, images, taken);
    if (file) {
      taken.add(file);
      ensurePhoto(m, file);
      let r = rng(), t = "Rare";
      for (const [w, name] of GIFT_TIERS) { if (r < w) { t = name; break; } r -= w; }
      setTier(m, file, tierByName(t));
      if (party) m.photos[file].partyGift = party.label || "party"; else if (newYear) m.photos[file].newYear = year; else m.photos[file].holiday = year;
      u.extraSlots = (u.extraSlots || 0) + 1;   // the present comes with its own slot
      transfer(m, file, uid);
    }
    checkBadges(m, uid);
    out.push({ uid, file, tier: file ? m.photos[file].tier : null });
  }
  pushLog(m, `🎁 Gave ${out.length} players ${coins(coinsEach)} coins${party && !party.cat ? "" : ` and a ${party ? "party" : newYear ? "🎆 New Year" : "🎄 Christmas"} cat`}`);
  return out;
}

// 🎁 A thank-you gift: brand-new cats of the given rarities, straight into one player's collection.
// Remembered in m.gifts so the admin panel can undo it in one click.
export function grantCats(m, images, uid, tiers, giftId, why = "") {
  const u = m.users[uid];
  if (!u) return fail("That player isn't in the cat market.");
  if (m.gifts?.[giftId]) return fail("That gift was already given.");
  const taken = new Set([m.listing?.photo, ...m.drops.map((d) => d.photo)].filter(Boolean));
  const files = [];
  for (const name of tiers) {
    const t = tierByName(name);
    const file = t && freshCat(m, images, taken);
    if (!file) continue;
    taken.add(file);
    ensurePhoto(m, file);
    setTier(m, file, t);
    m.photos[file].gift = giftId;
    transfer(m, file, uid);
    files.push(file);
  }
  (m.gifts ||= {})[giftId] = { uid, files, why, at: new Date(clock()).toISOString() };
  checkBadges(m, uid);
  adminNote(m, `🎁 Gave ${u.name} ${files.map((f) => `Cat #${m.photos[f].id} (${m.photos[f].tier})`).join(", ")}${why ? ` (${why})` : ""}`);
  return { ok: true, files };
}

// ↩️ Undo a gift: the gifted cats the player still has are taken back (Ultras/Godlies retire, the rest go back in the pool)
export function adminUndoGift(m, giftId) {
  const g = m.gifts?.[giftId];
  if (!g) return fail("I can't find that gift.");
  if (g.undone) return fail("That gift was already undone.");
  const back = [], gone = [];
  for (const f of g.files) {
    const p = m.photos[f];
    if (!p || m.ownership[f] !== g.uid) { gone.push(p ? `#${p.id}` : "a fused cat"); continue; }
    releaseToPool(m, f);
    cancelSwapsFor(m, f);
    delete m.treats[f];
    queueRespawn(m, f);
    delete p.gift;
    back.push(`#${p.id}`);
  }
  g.undone = new Date(clock()).toISOString();
  const name = m.users[g.uid]?.name || "them";
  adminNote(m, `↩️ Undid the gift to ${name}: took back ${back.join(", ") || "nothing"}`);
  return { ok: true, message: `Took back ${back.length} cat${back.length === 1 ? "" : "s"} from ${name}${back.length ? ` (${back.join(", ")})` : ""}.${gone.length ? ` Couldn't take back ${gone.join(", ")}: they were already sold, traded or fused.` : ""}` };
}

async function runStep(ev, st) {
  const channelId = process.env.MARKET_CHANNEL_ID;
  if (st.kind === "post") return discord.postMessage(channelId, { content: st.text, allowed_mentions: { parse: [] } });
  if (st.kind === "grant") {
    const images = await listImages();
    return mutate((m) => grantCats(m, images, st.uid, st.tiers, ev.id, st.why), `Gift: ${ev.id}`);
  }
  if (st.kind === "gift") {
    const images = await listImages();
    let given = [];
    await mutate((m) => { given = st.newYear ? giftEveryone(m, images, st.coins, st.newYear, true) : st.party ? giftEveryone(m, images, st.coins, 0, false, { cat: st.cat !== false, label: ev.title }) : giftEveryone(m, images, st.coins, new Date(st.at).getUTCFullYear() - (new Date(st.at).getUTCMonth() === 0 ? 1 : 0)); return { ok: true }; }, `Event: ${ev.id} gifts`);
    const golds = given.filter((g) => g.tier === "Golden").map((g) => `<@${g.uid}>`);
    return discord.postMessage(channelId, { content: st.text.replace("{n}", given.length) + (golds.length ? `\n✨ Lucky ones who unwrapped a **Golden**: ${golds.join(", ")}` : ""), allowed_mentions: { parse: [] } });
  }
  if (st.kind === "backfill") return mutate((m) => { for (const [uid, n] of Object.entries(st.claims)) if (m.users[uid]) { m.users[uid].stats ||= {}; m.users[uid].stats.claims = (m.users[uid].stats.claims || 0) + n; } return { ok: true }; }, "Count this season's claims");
  if (st.kind === "drop") return spawnCat({ tier: st.tier, internal: true, event: ev.id, headline: st.headline || ev.headline || "🎄 Christmas drop" });
  if (st.kind === "troll") return spawnCat({ troll: { tier: st.tier, mode: st.mode }, event: ev.id, headline: st.headline || ev.headline || "🎄 Christmas drop" });
}

export async function runEvents() {
  if (process.env.EVENTS_OFF === "1") return { ok: true, off: true };   // (tests that aren't about events)
  const now = clock();
  const { market } = await readMarket();
  if (market.paused) return { ok: true, paused: true };
  const due = [];
  for (const ev of [...EVENTS, ...(market.schedule || [])]) ev.steps.forEach((st, i) => {
    const key = `${ev.id}:${i}`;
    const t = Date.parse(st.at), until = st.until ? Date.parse(st.until) : t + 15 * 60000;
    if (!market.eventDone?.[key] && now >= t && now < until) due.push({ ev, st, key });
  });
  let ran = 0;
  for (const d of due) {
    // mark it done first, so two checks running at the same moment can't both do it
    const mine = await mutate((m) => {
      m.eventDone ||= {};
      if (m.eventDone[d.key]) return { noSave: true, ok: false };
      m.eventDone[d.key] = new Date(clock()).toISOString();
      return { ok: true };
    }, `Event: ${d.key}`);
    if (!mine.ok) continue;
    try { await runStep(d.ev, d.st); ran++; } catch (e) { console.error(`event step ${d.key} failed:`, e); }
  }
  return { ok: true, ran };
}
export async function runEventsSafe() {
  try { return await runEvents(); } catch (e) { console.error("events failed:", e); return { ok: false, message: String(e?.message || e) }; }
}



// =====================================================================
// 📜 Weekly quests: 3 small goals for everyone, new ones every Monday (Eastern). Progress counts from the
// moment the week starts (or when you first play that week), and rewards pay out as soon as a goal is done.
// =====================================================================
const QUEST_POOL = [
  { id: "claim5", stat: "claims", n: 5, text: "Claim 5 cats", reward: 30000 },
  { id: "claim10", stat: "claims", n: 10, text: "Claim 10 cats", reward: 60000 },
  { id: "pet15", stat: "pets", n: 15, text: "Pet your cats 15 times", reward: 25000 },
  { id: "pet40", stat: "pets", n: 40, text: "Pet your cats 40 times", reward: 50000 },
  { id: "fuse1", stat: "fusions", n: 1, text: "Fuse cats once", reward: 40000 },
  { id: "trade1", stat: "trades", n: 1, text: "Finish a trade with someone", reward: 40000 },
  { id: "bank2", stat: "bankBuys", n: 2, text: "Buy 2 cats from the /bank", reward: 30000 },
  { id: "daily5", stat: "dailies", n: 5, text: "Collect /daily 5 times", reward: 35000 },
  { id: "shop3", stat: "shopBuys", n: 3, text: "Buy 3 things from the /shop", reward: 30000 },
  { id: "protect1", stat: "protects", n: 1, text: "Buy protection once", reward: 20000 },
];
const QUEST_ALL_BONUS = 50000;
const WEEK = 7 * DAY;
const WEEK_ZERO = Date.parse("2026-12-28T05:00:00Z");   // a Monday, midnight Eastern
export const weekOf = (now = clock()) => Math.floor((now - WEEK_ZERO) / WEEK);
const weekCount = (u, stat, wk) => (u.week && u.week.n === wk ? u.week.c[stat] || 0 : 0);
export function questsFor(week) {
  // the same 3 for everyone, a different mix each week
  const pool = QUEST_POOL.slice();
  let x = (week * 2654435761) >>> 0;
  const pick = [];
  const usedStats = new Set();
  while (pick.length < 3 && pool.length) {
    x = (x * 1103515245 + 12345) >>> 0;
    const q = pool.splice(x % pool.length, 1)[0];
    if (usedStats.has(q.stat)) continue;
    usedStats.add(q.stat); pick.push(q);
  }
  return pick;
}
// pays out any quest that's done (called after every action, like badges)
export function checkQuests(m, uid, now = clock()) {
  const S = cfg(m);
  const u = m.users[uid];
  if (!u || !s3On(m) || !(S.QUEST_REWARD_SCALE > 0)) return [];
  const wk = weekOf(now);
  if (!u.quests || u.quests.week !== wk) u.quests = { week: wk, done: [] };
  const out = [];
  const qs = questsFor(wk);
  for (const q of qs) {
    if (u.quests.done.includes(q.id)) continue;
    if (weekCount(u, q.stat, wk) >= q.n) {
      const pay = Math.round(q.reward * S.QUEST_REWARD_SCALE);
      u.coins += pay; u.quests.done.push(q.id);
      out.push({ text: q.text, reward: pay });
    }
  }
  if (out.length && qs.every((q) => u.quests.done.includes(q.id)) && !u.quests.bonus) {
    const pay = Math.round(QUEST_ALL_BONUS * S.QUEST_REWARD_SCALE);
    u.coins += pay; u.quests.bonus = true;
    out.push({ text: "All 3 quests this week!", reward: pay });
  }
  return out;
}
export function questsView(m, user, now = clock()) {
  const S = cfg(m);
  ensureUser(m, user.id, user.name);
  const paid = checkQuests(m, user.id, now);
  const u = m.users[user.id];
  if (!s3On(m)) return { ok: true, noSave: true, message: `📜 **Weekly quests start with Season ${SEASON3}!** 3 small goals every week, paid in coins, plus a bonus for doing all 3.` };
  if (!(S.QUEST_REWARD_SCALE > 0)) return { ok: true, noSave: !paid.length, message: "📜 Weekly quests are switched off right now." };
  const wk = weekOf(now);
  const ends = WEEK_ZERO + (wk + 1) * WEEK;
  const lines = questsFor(wk).map((q) => {
    const have = Math.min(q.n, weekCount(u, q.stat, wk));
    const done = u.quests.done.includes(q.id);
    return `${done ? "✅" : "⬜"} **${q.text}** · ${done ? "done" : `${have}/${q.n}`} · 💰 ${coins(Math.round(q.reward * S.QUEST_REWARD_SCALE))}`;
  });
  return { ok: true, noSave: !paid.length,
    message: `📜 **This week's quests** (new ones <t:${Math.floor(ends / 1000)}:R>)\\n${lines.join("\\n")}\\n🎁 Finish all 3 for a **${coins(Math.round(QUEST_ALL_BONUS * S.QUEST_REWARD_SCALE))} coin** bonus.` +
      (paid.length ? `\\n\\n${paid.map((x) => `🎉 Quest done: ${x.text} **+${coins(x.reward)} coins**`).join("\\n")}` : "") };
}

// =====================================================================
// 🏛️ Prestige: every season's final net worth adds up forever, and unlocks a title that survives every wipe
// =====================================================================
export const PRESTIGE = [
  { min: 400e6, emoji: "🌟", title: "Cat Legend" },
  { min: 150e6, emoji: "💼", title: "Cat Tycoon" },
  { min: 50e6, emoji: "🎩", title: "Cat Baron" },
  { min: 10e6, emoji: "🧺", title: "Cat Collector" },
  { min: 1e6, emoji: "🐾", title: "Cat Fan" },
];
export function prestigeOf(m, uid) {
  const pts = m.hall?.[uid]?.prestige || 0;
  const t = PRESTIGE.find((x) => pts >= x.min) || null;
  const next = PRESTIGE.slice().reverse().find((x) => pts < x.min) || null;
  return { points: pts, title: t, next };
}
export const prestigeTag = (m, uid) => { const t = prestigeOf(m, uid).title; return t ? `${t.emoji} ${t.title}` : ""; };

// =====================================================================
// 🧰 Admin panel tools: gifts, scheduled posts, the drop party builder, season numbers,
// player lookup, invites and season-end rewards
// =====================================================================
const ALL_TIER_NAMES = () => [...TIERS.map((t) => t.name), GOLDEN.name, ULTRA.name, GODLY.name];
// a fresh id that isn't used yet
function newId(prefix, taken) { let n = 0, id; do { id = `${prefix}-${clock().toString(36)}${n ? "-" + n : ""}`; n++; } while (taken(id)); return id; }
const etTime = (ms) => new Date(ms).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Detroit" });

// 🎁 Give one player brand-new cats (Ultra and Godly need the secret code)
export function adminGiftCats(m, images, uid, tiers, why, ultraCode) {
  if (!m.users[uid]) return fail("Pick a player who's in the cat market.");
  const list = (Array.isArray(tiers) ? tiers : []).filter(Boolean);
  if (!list.length) return fail("Pick at least one cat to give.");
  if (list.length > 10) return fail("10 cats at a time, max.");
  if (list.some((t) => !ALL_TIER_NAMES().includes(t))) return fail("One of those rarities doesn't exist.");
  if (list.some(isTop)) {
    if (!m.ultraCode) return fail("Set your Ultra/Godly code first (Cats tab), then try again.");
    if (!ultraCodeOk(m, ultraCode)) return fail("That's not the Ultra/Godly code. Nothing was given.");
  }
  const free = slotCap(m, uid) - ownedBy(m, uid).length;
  if (free < list.length) m.users[uid].extraSlots = (m.users[uid].extraSlots || 0) + (list.length - free);   // gifts always fit
  const id = newId("gift", (x) => !!m.gifts?.[x]);
  const r = grantCats(m, images, uid, list, id, String(why || "").trim().slice(0, 80));
  if (!r.ok) return r;
  return { ok: true, message: `🎁 Gave ${m.users[uid].name} ${r.files.map((f) => `Cat #${m.photos[f].id} (${m.photos[f].tier})`).join(", ")}${free < list.length ? `, plus ${list.length - free} free slot${list.length - free === 1 ? "" : "s"} so they fit` : ""}. Undo it any time under Safety → Gifts.` };
}

// 📣 Post a message as the bot later (or now)
export function adminSchedulePost(m, text, at) {
  const t = String(text || "").trim();
  if (!t) return fail("Type a message first.");
  if (t.length > 1800) return fail("Keep it under 1,800 characters.");
  const when = Date.parse(at);
  if (!Number.isFinite(when)) return fail("Pick when to post it.");
  if (when < clock() - 60000) return fail("That time has already passed.");
  if (when > clock() + 60 * DAY) return fail("Schedule it within the next 60 days.");
  pruneSchedule(m);
  (m.schedule ||= []).push({ id: newId("post", (x) => (m.schedule || []).some((y) => y.id === x)), title: `📣 ${t.split("\n")[0].slice(0, 60)}`, createdAt: new Date(clock()).toISOString(),
    steps: [{ at: new Date(when).toISOString(), until: new Date(when + 30 * 60000).toISOString(), kind: "post", text: t }] });
  adminNote(m, `Scheduled a post for ${etTime(when)}`);
  return { ok: true, message: `📣 Scheduled for ${etTime(when)} (Eastern). It goes out on the first check after that (they run every 5 minutes).` };
}

// 🎉 The drop party builder: turns a few choices into a list of timed steps
export function buildParty(c = {}, now = clock()) {
  const title = String(c.title || "Drop party").trim().slice(0, 60) || "Drop party";
  const emoji = String(c.emoji || "🎉").trim().slice(0, 8) || "🎉";
  const start = Date.parse(c.startAt);
  if (!Number.isFinite(start)) return fail("Pick when the party starts.");
  if (start < now) return fail("The start time has already passed.");
  if (start > now + 60 * DAY) return fail("Start it within the next 60 days.");
  const every = Math.round(Number(c.everyMin) || 5);
  if (every < 5 || every > 60 || every % 5) return fail("Drops can be every 5, 10, 15... up to 60 minutes (the bot checks every 5 minutes).");
  const counts = c.drops || {};
  const pool = [];
  for (const t of ALL_TIER_NAMES()) {
    const n = Math.max(0, Math.floor(Number(counts[t]) || 0));
    if (t === "Godly" && n) return fail("Real Godlies can only be the finale (with your code).");
    for (let i = 0; i < n; i++) pool.push(t);
  }
  const trolls = Math.max(0, Math.floor(Number(c.trolls) || 0));
  if (pool.length + trolls < 1) return fail("Add at least one drop.");
  if (pool.length + trolls > 40) return fail("40 drops max per party.");
  const rank = (t) => ALL_TIER_NAMES().indexOf(t);
  if (c.order !== "random") pool.sort((a, b) => rank(a) - rank(b));   // rarer toward the end
  else for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  // trolls go in evenly spaced, never first
  const seq = pool.map((t) => ({ kind: "drop", tier: t }));
  const fakes = ["Golden", "Ultra", "Godly"];
  for (let k = 0; k < trolls; k++) {
    const pos = Math.min(seq.length, Math.max(1, Math.round(((k + 1) * (seq.length + 1)) / (trolls + 1))));
    seq.splice(pos, 0, { kind: "troll", tier: fakes[Math.min(2, Math.floor((k * 3) / Math.max(1, trolls)))], mode: k % 2 ? "common" : "vanish" });
  }
  const finale = ["Golden", "Ultra", "Godly"].includes(c.finale) ? c.finale : "";
  const per = Math.max(0, Math.min(20, Math.floor(Number(c.perPerson) || 0)));
  const gift = Math.max(0, Math.floor(Number(c.giftCoins) || 0));
  const giftCat = !!c.giftCat;
  const iso = (ms) => new Date(ms).toISOString();
  const ts = (ms) => Math.floor(ms / 1000);
  const end = start + (seq.length - 1) * every * 60000 + (finale ? every * 60000 : 0);
  const steps = [];
  const announceH = Math.max(0, Math.min(72, Number(c.announceHours) || 0));
  if (announceH > 0) {
    const auto = `${emoji} **${title}!**\n⏳ Starts <t:${ts(start)}:t> (<t:${ts(start)}:R>): a cat drops here **every ${every} minutes**${c.order !== "random" ? ", and they get **rarer as it goes**" : ""}.` +
      (gift || giftCat ? `\n🎁 **Everyone who plays gets a present** when it starts.` : "") +
      (finale ? `\n${tierByName(finale).emoji} **Grand finale** at <t:${ts(end)}:t>.` : "") +
      (per ? `\nYou can grab up to **${per}** party cat${per === 1 ? "" : "s"} each, so everyone gets a shot.` : "") +
      (trolls ? `\nAnd watch out, not every drop is what it seems... 😈` : "");
    steps.push({ at: iso(Math.max(now, start - announceH * HOUR)), until: iso(start - 60000), kind: "post", text: String(c.announceText || "").trim().slice(0, 1800) || auto });
  }
  steps.push({ at: iso(start), until: iso(start + 15 * 60000), kind: "post", text: String(c.kickoffText || "").trim().slice(0, 1800) || `${emoji} **${title} starts NOW!** A cat drops here every ${every} minutes.${per ? ` Max ${per} party cat${per === 1 ? "" : "s"} each.` : ""} Go go go!` });
  if (gift || giftCat) steps.push({ at: iso(start), until: iso(start + 30 * 60000), kind: "gift", party: true, coins: gift, cat: giftCat,
    text: `🎁 **Presents!** All **{n}** players just got ${[gift ? `**${coins(gift)} coins**` : "", giftCat ? "a cat (Rare or better) with its own free slot" : ""].filter(Boolean).join(" and ")}. Check \`/mycats\`!` });
  seq.forEach((x, i) => steps.push({ at: iso(start + i * every * 60000), ...x }));
  if (finale) steps.push({ at: iso(end), kind: "drop", tier: finale, headline: "Grand finale" });
  steps.push({ at: iso(end + 5 * 60000), until: iso(end + 65 * 60000), kind: "post", text: String(c.wrapText || "").trim().slice(0, 1800) || `${emoji} **That's a wrap!** Thanks for coming to the ${title}. 🐱` });
  return { ok: true, party: { id: `party-${now.toString(36)}`, title, perPerson: per || undefined, headline: `${emoji} ${title}`, createdAt: iso(now), steps } };
}
// a readable list of what will happen, for the preview
export function describeSteps(ev) {
  return ev.steps.map((st) => ({ at: st.at, when: etTime(Date.parse(st.at)),
    what: st.kind === "post" ? `📣 Post: ${st.text.split("\n")[0].replace(/\*\*/g, "").slice(0, 90)}`
      : st.kind === "gift" ? `🎁 Presents for everyone${st.coins ? `: ${coins(st.coins)} coins` : ""}${st.cat ? `${st.coins ? " +" : ":"} a cat` : ""}`
      : st.kind === "drop" ? `${tierByName(st.tier)?.emoji || ""} ${st.tier} drop${st.headline === "Grand finale" ? " (grand finale)" : ""}`
      : st.kind === "troll" ? `😈 Troll: fake ${st.tier} (${st.mode === "vanish" ? "vanishes" : "turns into a Common"})`
      : st.kind }));
}
export function adminPlanParty(m, c, save, ultraCode) {
  const b = buildParty(c);
  if (!b.ok) return b;
  if (b.party.steps.some((st) => st.tier === "Godly" && st.kind === "drop")) {
    if (!m.ultraCode) return fail("Set your Ultra/Godly code first (Cats tab) to end with a Godly.");
    if (!ultraCodeOk(m, ultraCode)) return fail("That's not the Ultra/Godly code.");
  }
  const preview = describeSteps(b.party);
  if (!save) return { ok: true, noSave: true, preview, message: `Preview: ${preview.length} steps, from ${preview[0].when} to ${preview.at(-1).when} (Eastern).` };
  b.party.id = newId("party", (x) => (m.schedule || []).some((y) => y.id === x));
  (m.schedule ||= []).push(b.party);
  pruneSchedule(m);
  adminNote(m, `Scheduled "${b.party.title}" (starts ${etTime(Date.parse(c.startAt))})`);
  return { ok: true, preview, message: `🎉 "${b.party.title}" is scheduled. It runs by itself; you can cancel it any time before it ends.` };
}
export function adminCancelScheduled(m, id) {
  const i = (m.schedule || []).findIndex((x) => x.id === id);
  if (i < 0) return fail("That's not scheduled any more.");
  const [x] = m.schedule.splice(i, 1);
  adminNote(m, `Cancelled ${x.title}`);
  return { ok: true, message: `Cancelled ${x.title}. Anything it already posted stays.` };
}
function scheduleRows(m, now = clock()) {
  const out = [];
  for (const x of m.schedule || []) {
    const left = x.steps.map((st, i) => ({ st, i })).filter(({ st, i }) => !m.eventDone?.[`${x.id}:${i}`] && Date.parse(st.until || Date.parse(st.at) + 15 * 60000) > now);
    out.push({ id: x.id, title: x.title, steps: x.steps.length, left: left.length, next: left[0] ? etTime(Date.parse(left[0].st.at)) : null, preview: describeSteps(x) });
  }
  return out;
}
// tidy: forget scheduled things that finished over a day ago
function pruneSchedule(m, now = clock()) {
  if (!m.schedule) return;
  m.schedule = m.schedule.filter((x) => x.steps.some((st) => Date.parse(st.until || Date.parse(st.at) + 15 * 60000) > now - DAY));
}

// 📈 The season at a glance: standings now, base vs boosted income, and where everyone ends up at this pace
function baseIncome(m, uid) { return Math.round(softcap(m, ownedBy(m, uid).reduce((s, f) => s + (isJailed(m, f) ? 0 : baseRate(m, f)), 0) * (1 + collectionBonus(m, uid)))); }
export function seasonStats(m, now = clock()) {
  const S = seasonOf(m);
  const ends = S.endsAt ? Date.parse(S.endsAt) : NaN;
  const hoursLeft = Number.isFinite(ends) ? Math.max(0, (ends - now) / HOUR) : null;
  const rows = leaderboard(m, 50).map(({ uid, worth }) => {
    const u = m.users[uid] || {};
    const base = baseIncome(m, uid), boosted = incomePerHour(m, uid);
    return { id: uid, name: u.name || "someone", worth: Math.round(worth), coins: Math.round(u.coins || 0), base, boosted,
      projected: hoursLeft === null ? null : Math.round(worth + base * hoursLeft),
      claims: u.stats?.claims || 0, bankBuys: u.stats?.bankBuys || 0, fusions: u.stats?.fusions || 0 };
  });
  // when (if ever) the projected winner passes the current leader
  let pass = null;
  if (hoursLeft !== null && rows.length > 1) {
    const byProj = rows.slice().sort((a, b) => b.projected - a.projected);
    const lead = rows[0], next = byProj[0];
    if (next.id !== lead.id && next.base > lead.base) {
      const h = (lead.worth - next.worth) / (next.base - lead.base);
      pass = { who: next.name, over: lead.name, when: etTime(now + h * HOUR) };
    }
  }
  return { number: S.number, endsAt: S.endsAt, hoursLeft, rows, pass };
}

// 🔍 Everything about one player
function playerInfo(m, uid) {
  const u = m.users[uid] || {};
  const st = u.stats || {};
  const name = (id) => m.users[id]?.name || m.hall?.[id]?.name || `someone (${String(id).slice(-4)})`;
  const invited = Object.entries(m.invites || {}).filter(([, v]) => v.by === uid).map(([id, v]) => ({ name: name(id), status: v.status || "pending", at: v.at }));
  const by = m.invites?.[uid]?.by;
  return {
    stats: { claims: st.claims || 0, bankBuys: st.bankBuys || 0, fusions: st.fusions || 0, pets: st.pets || 0, trades: st.trades || 0, protects: st.protects || 0, invites: st.invites || 0 },
    spent: { total: st.shopSpent || 0, bed: st.spent_bed || 0, treat: st.spent_treat || 0, yarn: st.spent_yarn || 0, catnip: st.spent_catnip || 0, bedRefunds: st.bedRefunds || 0, beds: st.beds || 0 },
    beds: ownedBy(m, uid).filter((f) => m.photos[f]?.beds > 0).map((f) => ({ id: m.photos[f].id, beds: m.photos[f].beds, cost: bedCost(m, f) })),
    recent: (u.recent || []).slice(0, 15),
    invitedBy: by ? name(by) : null,
    invited,
    gifts: Object.values(m.gifts || {}).filter((g) => g.uid === uid).map((g) => ({ why: g.why, at: g.at, undone: !!g.undone, cats: g.files.length })),
    badges: Object.keys(u.badges || {}).length,
  };
}

// 📨 Every invite: who brought whom, and whether it paid out
function inviteRows(m) {
  const name = (id) => m.users[id]?.name || m.hall?.[id]?.name || `new member …${String(id).slice(-4)}`;
  return Object.entries(m.invites || {}).map(([id, v]) => ({ newcomer: name(id), by: name(v.by), at: v.at, status: v.status || "pending", paidAt: v.paidAt || null }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 80);
}

// 🏁 Prizes for next season's head start, set ahead of time and handed out by "End season"
export function adminSeasonRewards(m, r = {}) {
  const places = [0, 1, 2].map((i) => {
    const x = (r.places || [])[i] || {};
    const tier = ALL_TIER_NAMES().includes(x.tier) && !isTop(x.tier) ? x.tier : "";
    return { coins: Math.max(0, Math.min(1e9, Math.floor(Number(x.coins) || 0))), slots: Math.max(0, Math.min(20, Math.floor(Number(x.slots) || 0))), tier };
  });
  const roleName = String(r.roleName || "").trim().slice(0, 100);
  const roleColor = /^#?[0-9a-f]{6}$/i.test(String(r.roleColor || "")) ? String(r.roleColor).replace("#", "") : "";
  m.seasonRewards = { places, roleName, roleColor };
  adminNote(m, "Saved the season-end rewards");
  return { ok: true, message: "Saved. They're handed out automatically when you end the season." };
}

// =====================================================================
// 🛟 Emergency undo: put market.json back to how it was at an earlier commit (GitHub keeps every save).
// Kept from now: admin settings, pause switch, member/invite tracking (so nobody gets a 2nd welcome drop),
// the leaderboard message, Top Cat, role shop, seasons and the Ultra code. Everyone is paid their normal
// income (with the cats they had back then) from that moment until now, or until the market was paused.
// =====================================================================
const RESTORE_KEEP = ["schedule", "seasonRewards", "eventDone", "rolePanels", "servers", "homeInvite", "settings", "paused", "memberSeen", "inviteUses", "invites", "inviteCodes", "joinDropTimes", "board", "topCat", "topCatAnnouncedAt", "roleShop", "season", "seasons", "hall", "ultraCode", "adminLog"];
export async function adminRestore({ ref, confirm } = {}) {
  if (confirm !== "RESTORE") return fail("Type RESTORE (in capitals) to confirm.");
  ref = String(ref || "").trim();
  if (!/^[0-9a-f]{7,40}$/i.test(ref)) return fail("Give the commit to go back to (its id, like 7a0dd7e2).");
  let res;
  try { res = await fetch(`${GH}/repos/${OWNER}/${REPO}/contents/market.json?ref=${ref}`, { headers: ghHeaders(), signal: AbortSignal.timeout(8000) }); }
  catch (e) { return fail(`Couldn't load that save: ${netProblem(e)}`); }
  if (!res.ok) return fail(`Couldn't load market.json at ${ref} (error ${res.status}).`);
  const data = await res.json();
  let parsed;
  try { parsed = parseMarket(await fileText(data, "load that save")); } catch (e) { return fail("That save isn't readable."); }
  return mutate((m) => {
    const old = normalize(JSON.parse(JSON.stringify(parsed)));
    migrate(old);
    const pausedAt = m.paused ? Date.parse(m.adminLog.find((l) => l.text === "Market paused")?.t || "") : NaN;
    const until = Number.isFinite(pausedAt) ? pausedAt : clock();
    old.paused = false;
    accrue(old, until);                       // income from then until now (or until the pause), with the cats people had then
    for (const k of RESTORE_KEEP) { if (k in m) old[k] = m[k]; else delete old[k]; }
    if (old.paused) for (const u of Object.values(old.users)) u.incomeAt = new Date(until).toISOString();
    for (const k of Object.keys(m)) delete m[k];
    Object.assign(m, old);
    adminNote(m, `Restored the market to save ${ref.slice(0, 8)}`);
    return { ok: true, message: `The market is back to save ${ref.slice(0, 8)}. ${m.paused ? "It's still paused: press Resume when you're ready." : ""}`.trim() };
  }, `Admin: restore market to ${ref.slice(0, 8)}`);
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
  cancelSwapsFor(m, f);
  adminNote(m, `Gave Cat #${p.id} to ${u.name}${from ? ` (from ${whoIs(m, from)})` : ""}`);
  return { ok: true, message: `Cat #${p.id} now belongs to ${u.name}${from ? ` (it was ${whoIs(m, from)}'s)` : ""}.` };
}

export function adminTakeCat(m, num) {
  const f = findByNumber(m, num);
  const owner = f && m.ownership[f];
  if (!owner) return fail(`Nobody owns Cat #${num}.`);
  const p = m.photos[f];
  releaseToPool(m, f);
  cancelSwapsFor(m, f);
  const retired = queueRespawn(m, f);
  adminNote(m, `Took Cat #${p.id} from ${whoIs(m, owner)} (${retired ? `${p.tier}, retired for good` : "back in the pool"})`);
  return { ok: true, message: retired ? `Cat #${p.id} (${p.tier}) was taken from ${whoIs(m, owner)} and retired for good. ${p.tier === "Godly" ? "Godlies" : "Ultras"} never go back on the market.` : `Cat #${p.id} was taken from ${whoIs(m, owner)} and is back in the pool.` };
}

// Lets a jailed cat out early
export function adminUnjail(m, num) {
  const f = findByNumber(m, num);
  if (!f || !isJailed(m, f)) return fail(`Cat #${num} isn't in jail.`);
  const owner = m.ownership[f];
  delete m.jailed[f];
  adminNote(m, `Let Cat #${m.photos[f].id} out of jail (${whoIs(m, owner)})`);
  return { ok: true, message: `Cat #${m.photos[f].id} is out of jail.` };
}

// Gives a player protection for some hours from now (0 takes it away)
export function adminProtect(m, uid, hours) {
  const u = adminUser(m, uid);
  if (!u) return fail(NOT_AN_ID);
  const n = Number(hours);
  if (hours === "" || hours === null || typeof hours === "boolean" || !Number.isFinite(n) || n < 0 || n > 8760) return fail("Hours must be a number from 0 to 8760.");
  if (n === 0) { delete u.protectedUntil; adminNote(m, `Removed protection from ${u.name}`); return { ok: true, message: `${u.name} is no longer protected.` }; }
  u.protectedUntil = new Date(clock() + n * HOUR).toISOString();
  adminNote(m, `Protected ${u.name} for ${n}h`);
  return { ok: true, message: `${u.name} is protected for ${n} hour${n === 1 ? "" : "s"}.` };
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
  for (const f of owned) { releaseToPool(m, f); queueRespawn(m, f); }
  for (const [id, s] of Object.entries(m.swaps)) if (s.from === uid || s.to === uid) delete m.swaps[id];
  m.users[uid] = { name: m.users[uid]?.name || "someone", coins: cfg(m).START_COINS, lastDaily: null };
  adminNote(m, `Reset ${name} (${owned.length} cats returned)`);
  return { ok: true, message: `${name} was reset: ${owned.length} cat${owned.length === 1 ? "" : "s"} returned to the pool, coins back to ${coins(cfg(m).START_COINS)}.` };
}

// Posts a special listing right now. The cat stays claimable until someone takes it or a later tick closes it.
export async function spawnCat({ file, tier, value, ultraCode, troll, internal = false, event = null, headline = null } = {}) {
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
      const free = images.filter((f) => f.length <= 80 && !m.ownership[f] && f !== m.listing?.photo && !open.has(f) && !isTop(m.photos[f]?.tier));
      pick = free.length ? free[Math.floor(rng() * free.length)] : nextEdition(m, images.filter((f) => f.length <= 80 && f !== m.listing?.photo && !open.has(f)));
      if (!pick) return fail("Every cat photo (and every edition) is already owned or up for claiming.");
    }
    if (baseFile(pick).length > 80) return fail("That file name is too long for a claim button (80 characters max). Rename the photo first.");
    if (m.ownership[pick]) return fail("Someone already owns that cat.");
    if (m.listing?.photo === pick || open.has(pick)) return fail("That cat is already up for claiming.");
    const p = ensurePhoto(m, pick);
    if (troll) {
      // 😈 a troll drop: it LOOKS like a rare cat, but it's really a Common (or vanishes when clicked)
      const ft = tierByName(troll.tier);
      if (!ft || ft === TIERS[0]) return fail("Pick what the troll drop pretends to be (Uncommon up to Godly).");
      if (troll.mode !== "common" && troll.mode !== "vanish") return fail("Pick what happens when someone claims it.");
      setTier(m, pick, TIERS[0]);
      const fake = { tier: ft.name, value: Math.round(ft.min + rng() * (ft.max - ft.min)) };
      m.drops.push({ photo: pick, messageId: null, channelId, at: new Date(clock()).toISOString(), troll: troll.mode, fake, ...(event ? { event } : {}) });
      adminNote(m, `😈 Spawned a troll drop: Cat #${p.id} pretends to be ${aOrAn(ft.name)} ${ft.name} (${troll.mode === "vanish" ? "vanishes" : "really a Common"})`);
      return { ok: true, file: pick, p: { ...p, tier: fake.tier, value: fake.value }, edLine: editionLine(m, pick), troll: troll.mode };
    }
    if (tier) {
      const t = tierByName(tier);
      if (!t) return fail(`Unknown rarity "${tier}".`);
      if ((t === ULTRA || t === GODLY) && !internal) {   // one secret code for both
        if (!m.ultraCode) return fail("Set your Ultra/Godly code first (Spawn a cat → Ultra/Godly code), then try again.");
        if (!ultraCodeOk(m, ultraCode)) return fail(`That's not the Ultra/Godly code. No ${t.name} cat was spawned.`);
      }
      if (p.tier !== t.name) { p.tier = t.name; p.value = Math.round(t.min + rng() * (t.max - t.min)); }
    }
    if (value !== undefined && value !== null && value !== "") {
      const v = Number(value);
      const maxV = p.tier === "Godly" ? GODLY.max : S.MAX_VALUE;
      if (!Number.isInteger(v) || v < S.MIN_VALUE || v > maxV) return fail(`Value must be a whole number from ${S.MIN_VALUE} to ${maxV}.`);
      p.value = v;
    }
    m.drops.push({ photo: pick, messageId: null, channelId, at: new Date(clock()).toISOString(), ...(event ? { event } : {}) });
    adminNote(m, `Spawned Cat #${p.id} (${p.tier}, ${coins(p.value)} coins)${event ? ` for ${event}` : ""}`);
    return { ok: true, file: pick, p: { ...p }, edLine: editionLine(m, pick) };
  }, "Admin: spawn a cat");
  if (!out.ok) return out;
  let msg;
  try {
    const body = listingBody(out.p, out.file, headline || (out.p.edition > 1 ? "Special drop (new edition)" : "Special drop"));
    if (out.edLine) body.content = body.content.replace(/📄[^\n]*\n/, out.edLine);
    msg = await discord.postMessage(channelId, body);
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
  if (out.troll) return { ok: true, message: `😈 Troll drop posted: Cat #${out.p.id} looks like ${aOrAn(out.p.tier)} ${out.p.tier}. When someone claims it, it ${out.troll === "vanish" ? "vanishes" : "turns out to be a plain Common"}.`, file: out.file };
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
    const jailedMs = jailLeft(m, file);
    return { file, photo: baseFile(file), edition: p.edition || 1, holiday: p.holiday || null, id: p.id, tier: p.tier, value: p.value, income: incomeOf(m, file), owner: m.ownership[file] || null, forSale: m.forSale[file]?.price ?? null, jailedMinutes: jailedMs ? Math.ceil(jailedMs / 60000) : 0 };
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
    protectedMinutes: Math.ceil(protectedLeft(m, uid) / 60000),
    info: playerInfo(m, uid),
    cats: ownedBy(m, uid).filter((f) => m.photos[f]).map(catRow).sort((a, b) => a.id - b.id),
  })).sort((a, b) => b.worth - a.worth);
  const pickTunable = (src) => Object.fromEntries(Object.keys(TUNABLE).map((k) => [k, src[k]]));
  return {
    players,
    cats: Object.keys(m.photos).map(catRow).sort((a, b) => a.id - b.id),
    unlisted: images.filter((f) => !m.photos[f]).sort(),
    images: [...images].sort(),
    tiers: [...TIERS.map((t) => t.name), GOLDEN.name, ULTRA.name, GODLY.name],
    ultraCodeSet: !!m.ultraCode,
    godly: { crafted: m.godlyCrafted || 0, max: cfg(m).GODLY_MAX_CRAFTS },
    gifts: Object.entries(m.gifts || {}).map(([id, g]) => ({ id, name: m.users[g.uid]?.name || g.uid, why: g.why || "", at: g.at, undone: g.undone || null,
      cats: g.files.map((f) => ({ id: m.photos[f]?.id ?? null, tier: m.photos[f]?.tier || "fused", owned: m.ownership[f] === g.uid })) })).reverse(),
    schedule: scheduleRows(m),
    seasonStats: seasonStats(m),
    invites: inviteRows(m),
    seasonRewards: m.seasonRewards || null,
    paused: m.paused,
    listing: m.listing ? { photo: m.listing.photo, id: m.photos[m.listing.photo]?.id ?? null } : null,
    drops: m.drops.length,
    board: { configured: !!process.env.LEADERBOARD_CHANNEL_ID, posted: !!(m.board && m.board.messageId) },
    jailed: Object.keys(m.jailed).filter((f) => isJailed(m, f)).length,
    tunable: TUNABLE,
    defaults: { ...pickTunable(SETTINGS), TIER_INCOME: { ...TIER_INCOME } },
    settings: { ...pickTunable(S), TIER_INCOME: { ...S.TIER_INCOME } },
    adminLog: m.adminLog.slice(0, 20),
    season: seasonOf(m),
    seasons: (m.seasons || []).slice(-5).map((x) => ({ number: x.number, endedAt: x.endedAt, top: x.top.slice(0, 3), trophy: x.trophy?.name || null })),
    roleShop: (m.roleShop || []).map((r) => ({ roleId: r.roleId, name: r.name, price: r.price, color: r.color || 0 })),
    servers: Object.entries(m.servers || {}).map(([id, s]) => ({ id, name: s.name, channelId: s.channelId, at: s.at, fails: s.fails || 0, pings: !!s.pingRoleId })),
    rolePanels: Object.entries(m.rolePanels || {}).map(([id, p]) => ({ id, channelId: p.channelId, title: p.title, buttons: p.buttons.map((b) => ({ label: b.label, emoji: b.emoji || "", roleId: b.roleId })) })),
  };
}
