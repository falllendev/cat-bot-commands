export const config = {
  api: {
    bodyParser: false,
  },
};

import { verifyKey, InteractionType, InteractionResponseType } from "discord-interactions";

const PUBLIC_KEY = process.env.DISCORD_PUBLIC_KEY;
const OWNER = "falllendev";
const REPO = "Cat-bot";

function getRawBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => { data += chunk; });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  const signature = req.headers["x-signature-ed25519"];
  const timestamp = req.headers["x-signature-timestamp"];
  const rawBody = await getRawBody(req);

  const isValid = verifyKey(rawBody, signature, timestamp, PUBLIC_KEY);
  if (!isValid) {
    return res.status(401).send("Bad request signature");
  }

  const interaction = JSON.parse(rawBody);

  if (interaction.type === InteractionType.PING) {
    return res.json({ type: InteractionResponseType.PONG });
  }

  if (interaction.type === InteractionType.APPLICATION_COMMAND) {
    const commandName = interaction.data.name;

    if (commandName === "fatcat") {
      try {
        const listRes = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/`);
        const files = await listRes.json();
        const images = files.filter(f => /\.(jpe?g|png|gif)$/i.test(f.name));
        const pick = images[Math.floor(Math.random() * images.length)];
        const imageUrl = `https://raw.githubusercontent.com/${OWNER}/${REPO}/main/${encodeURIComponent(pick.name)}`;

        return res.json({
          type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
          data: { content: imageUrl }
        });
      } catch (e) {
        return res.json({
          type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
          data: { content: "Couldn't fetch a cat photo right now, try again in a bit." }
        });
      }
    }
  }

  return res.status(400).send("Unknown interaction type");
}
