// `cli site`: chores of the site itself (not the game data or the plans).
import { defineCommand } from "@stdx/cli";
import { icons } from "./icons.ts";

export const site = defineCommand({
  name: "site",
  description: "The site itself: its icons",
  commands: [icons],
});
