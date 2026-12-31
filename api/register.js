import { discord } from "../lib/market.js";

const catArg = (description) => ({ type: 4, name: "cat", description, required: true, min_value: 1 });

export const COMMANDS = [
  { name: "fatcat", description: "Get a random cat photo" },
  {
    name: "setup",
    description: "Make an hourly cat photo channel in this server (server admins only)",
    default_member_permissions: "32",   // Manage Server
    contexts: [0],                      // servers only, not DMs
    options: [
      { type: 7, name: "channel", description: "Use a channel you already have (leave empty and I'll make one)", channel_types: [0, 5] },
      { type: 5, name: "turn_off", description: "Stop the hourly cat photos in this server" },
      { type: 5, name: "pings", description: "Make a 🐱 Cat pings role + button so people can get pinged (default: yes)" },
    ],
  },
  { name: "mycats", description: "See your cat collection and your coins (or someone else's)", options: [{ type: 6, name: "player", description: "Whose cats to look at (leave empty for yours)" }] },
  { name: "cat", description: "Look at a cat from the market", options: [{ type: 4, name: "id", description: "The cat's number, like 12", required: true, min_value: 1 }] },
  { name: "daily", description: "Collect your daily coins" },
  { name: "slots", description: "See your cat slots and buy more room for cats" },
  { name: "bank", description: "Sell a cat to the bank, or buy a random unclaimed cat from the vault" },
  { name: "pet", description: "Pet one of your cats for bonus coins (a few times an hour)", options: [{ type: 4, name: "cat", description: "Which cat (leave empty to pet your best one that's ready)", min_value: 1 }] },
  { name: "protect", description: "Buy protection so nobody can steal your cats" },
  {
    name: "shop",
    description: "The cat shop: treats, yarn, catnip and cozy beds",
    options: [
      { type: 3, name: "item", description: "What to buy (leave empty to see prices)", choices: [
        { name: "🐟 Fish Treat (one cat earns double for 2h)", value: "treat" },
        { name: "🧶 Yarn Ball (all your cats +50% for 2h)", value: "yarn" },
        { name: "🌿 Catnip (next 3 pets pay triple)", value: "catnip" },
        { name: "🛏️ Cozy Bed (one cat +10% forever)", value: "bed" },
      ] },
      { type: 4, name: "cat", description: "Which cat (for Fish Treat and Cozy Bed)", min_value: 1 },
    ],
  },
  { name: "badges", description: "See your badges and your /daily streak" },
  {
    name: "fuse",
    description: "Merge spare cats into a rarer one (like 3 Commons into 1 Uncommon) and free up slots",
    options: [{ type: 3, name: "tier", description: "Which cats to merge", required: true, choices: [
      { name: "⚪ Commons → 🟢 Uncommon", value: "Common" },
      { name: "🟢 Uncommons → 🔵 Rare", value: "Uncommon" },
      { name: "🔵 Rares → 🟣 Legendary", value: "Rare" },
      { name: "🟣 Legendaries → ✨ Golden", value: "Legendary" },
      { name: "✨ Goldens → 💎 Ultra", value: "Golden" },
      { name: "💎 Ultras → 👑 Godly", value: "Ultra" },
    ] }],
  },
  { name: "roles", description: "The role shop: buy a role that shows next to your name" },
  { name: "invite", description: "Get your own invite link: every friend who joins drops a cat and earns you a big reward" },
  { name: "steal", description: "Try to steal a cat from another player (very risky!)", options: [{ type: 6, name: "player", description: "Who to rob", required: true }, { type: 4, name: "cat", description: "Which of their cats to go for (cats that earn more are harder to steal)", min_value: 1 }] },
  {
    name: "sell",
    description: "Sell one of your cats",
    options: [
      catArg("The number of your cat, like 12"),
      { type: 4, name: "price", description: "Your asking price in coins. Leave empty to sell to the bank instead.", min_value: 1 },
    ],
  },
  { name: "unsell", description: "Take one of your cats off the market", options: [catArg("The number of your cat, like 12")] },
  { name: "buy", description: "Buy a cat that another player is selling", options: [catArg("The number of the cat, like 12")] },
  {
    name: "trade",
    description: "Trade cats and/or coins. Just pick a player to choose cats from a menu.",
    options: [
      { type: 6, name: "player", description: "Who to trade with (on its own: opens a menu to pick cats)" },
      { type: 3, name: "give", description: "YOUR cats to give, like 12 or 12, 15, 40", max_length: 80 },
      { type: 3, name: "want", description: "THEIR cats you want, like 40 or 40, 41", max_length: 80 },
      { type: 4, name: "coins", description: "Coins you add to the deal", min_value: 1 },
      { type: 4, name: "ask", description: "Coins you want from them", min_value: 1 },
    ],
  },
  { name: "trades", description: "Your open trade offers, with Accept / Decline / Cancel buttons" },
  { name: "quests", description: "This week's 3 quests and your progress (new ones every Monday)" },
  { name: "collections", description: "Cat sets that boost ALL your income while you own them" },
];

// Sends the command list to Discord (also used by the admin panel's "Update slash commands" button)
export async function registerCommands() {
  const app = await discord.get("/oauth2/applications/@me");
  await discord.put(`/applications/${app.id}/commands`, COMMANDS);

  // Older versions may have registered commands for one server only, which would
  // show every command twice. Clear those so only the global ones remain.
  const clearedServers = [];
  const guilds = (await discord.get("/users/@me/guilds")) || [];
  for (const g of guilds) {
    const existing = (await discord.get(`/applications/${app.id}/guilds/${g.id}/commands`)) || [];
    if (existing.length) {
      await discord.put(`/applications/${app.id}/guilds/${g.id}/commands`, []);
      clearedServers.push(g.name || g.id);
    }
  }
  return { registered: COMMANDS.map((c) => "/" + c.name), clearedOldServerCommands: clearedServers };
}

// Open once in a browser after deploying:  https://cat-bot-commands.vercel.app/api/register?key=YOUR_ADMIN_KEY
export default async function handler(req, res) {
  // The dashboard can call this too, sending the key in a header (never in the address)
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "x-admin-key");
  if (req.method === "OPTIONS") return res.status(204).send("");
  const key = (req.query && req.query.key) || req.headers["x-admin-key"];
  if (!process.env.ADMIN_KEY || key !== process.env.ADMIN_KEY) {
    return res.status(401).json({ ok: false, error: "unauthorized" });
  }
  try {
    return res.status(200).json({ ok: true, ...(await registerCommands()) });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, error: e.message });
  }
}
