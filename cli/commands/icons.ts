// `cli site icons`: renders public/favicon.svg to the PNG icons the web manifest names, and draws the
// link-preview picture (public/og.png, og:image in Layout.astro).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineCommand } from "@stdx/cli";
import sharp from "sharp";
import { ROOT } from "../../integrations/plans.ts";

const pub = (file: string) => join(ROOT, "public", file);

export const icons = defineCommand({
  name: "icons",
  description: "Render the app's icons and link-preview picture from public/favicon.svg",
  async run({ stdout }) {
    const svg = readFileSync(pub("favicon.svg"));
    for (const size of [192, 512]) {
      await sharp(svg, { density: 384 })
        .resize(size, size)
        .png()
        .toFile(pub(`icon-${size}.png`));
    }
    // A maskable icon needs a safe zone: render the artwork at 80% on the background colour.
    const inner = await sharp(svg, { density: 384 }).resize(410, 410).png().toBuffer();
    await sharp({ create: { width: 512, height: 512, channels: 4, background: "#171717" } })
      .composite([{ input: inner, gravity: "center" }])
      .png()
      .toFile(pub("icon-maskable-512.png"));

    // The picture shown when a link to the site is shared (og:image in Layout.astro): 1200 × 630, the
    // logo beside the app's name on the light theme's colours.
    const logo = await sharp(svg, { density: 600 }).resize(380, 380).png().toBuffer();
    const card = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
      <rect width="1200" height="630" fill="#14110f" />
      <rect x="14" y="14" width="1172" height="602" rx="28" fill="#fdeedd" />
      <rect x="520" y="372" width="150" height="10" rx="5" fill="#ee5a45" />
      <g font-family="Helvetica Neue, Helvetica, Arial, sans-serif" fill="#14110f">
        <text x="520" y="250" font-size="92" font-weight="800">Georama</text>
        <text x="520" y="340" font-size="92" font-weight="800">Workshop</text>
        <text x="520" y="442" font-size="38" font-weight="600">Dark Chronicle (Dark Cloud 2)</text>
        <text x="520" y="492" font-size="30" fill="#5c534b">Checklists · Weapon planner · Database</text>
      </g>
    </svg>`);
    await sharp(card)
      .composite([{ input: logo, left: 90, top: 125 }])
      .png({ compressionLevel: 9, palette: true })
      .toFile(pub("og.png"));
    stdout("icons written");
  },
});
