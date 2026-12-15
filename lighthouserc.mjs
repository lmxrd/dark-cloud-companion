// Lighthouse CI (`pnpm lighthouse`, after `pnpm build`): audits a few pages of each kind from the
// built site, as Google's mobile test does (a mid-range phone on a slow connection), and fails when
// SEO or accessibility drops below its floor. Performance and best practices only warn: their scores
// vary from run to run on shared CI machines. Reports are written to .lighthouseci/ (git-ignored).
import { chromium } from "@playwright/test";
import planIds from "./src/data/plan-ids.json" with { type: "json" };

const plan = planIds.find((id) => id.startsWith("island-king-"));

export default {
  ci: {
    collect: {
      staticDistDir: "./dist",
      // The browser is Playwright's Chromium (`pnpm exec playwright install chromium`), as for the e2e tests.
      chromePath: process.env.CHROME_PATH ?? chromium.executablePath(),
      url: [
        "/dc2/",
        "/dc2/chapters/3/",
        `/dc2/library/plans/${plan}/`,
        "/dc2/compendium/weapons/chronicle-2/",
        "/dc2/compendium/weapons/build-up-chart/",
        "/dc2/compendium/items/holy-water/",
        "/dc2/tools/generate/",
      ],
      // The median of three runs evens out the noise.
      numberOfRuns: 3,
      // GitHub's Ubuntu runners don't allow Chromium's sandbox (unprivileged user namespaces are
      // blocked), as Playwright knows for the e2e tests; it only opens our own built pages here.
      settings: process.env.CI ? { chromeFlags: "--no-sandbox" } : {},
    },
    assert: {
      assertions: {
        "categories:seo": ["error", { minScore: 1 }],
        "categories:accessibility": ["error", { minScore: 0.95 }],
        "categories:best-practices": ["warn", { minScore: 0.95 }],
        "categories:performance": ["warn", { minScore: 0.8 }],
      },
    },
    upload: {
      target: "filesystem",
      outputDir: ".lighthouseci/reports",
    },
  },
};
