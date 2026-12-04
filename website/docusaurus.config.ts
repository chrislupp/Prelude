// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { themes as prismThemes } from "prism-react-renderer";
import type { Config } from "@docusaurus/types";
import type * as Preset from "@docusaurus/preset-classic";

// The version shown on the landing page starts as whatever the app's
// package.json said when the site was built, so the page is never blank while
// the release feed is still loading — and is still right if the feed is
// unreachable. The client upgrades it from the GitHub releases API on mount.
const appPackage = JSON.parse(
  readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"),
) as { version: string };

const organizationName = "chrislupp";
const projectName = "Prelude";

const config: Config = {
  title: "Prelude",
  tagline: "An augmented N2 diagram editor for multidisciplinary design optimization",
  favicon: "img/favicon.svg",

  url: `https://${organizationName}.github.io`,
  baseUrl: `/${projectName}/`,
  organizationName,
  projectName,
  trailingSlash: false,

  // A broken link is a 404 in a static build, which nothing else will catch.
  onBrokenLinks: "throw",
  markdown: { hooks: { onBrokenMarkdownLinks: "throw" } },

  customFields: {
    appVersion: appPackage.version,
    repoOwner: organizationName,
    repoName: projectName,
  },

  i18n: { defaultLocale: "en", locales: ["en"] },

  presets: [
    [
      "classic",
      {
        docs: {
          sidebarPath: "./sidebars.ts",
          editUrl: `https://github.com/${organizationName}/${projectName}/tree/main/website/`,
        },
        blog: false,
        theme: { customCss: "./src/css/custom.css" },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    image: "img/social-card.png",
    colorMode: {
      // One identity, executed once. The app ships a light theme for the
      // canvas you draw on; the site is the ink shell around it, and the
      // wordmark artwork is drawn for that background.
      defaultMode: "dark",
      disableSwitch: true,
      respectPrefersColorScheme: false,
    },
    navbar: {
      // No title beside it: the logo is the wordmark, whose p is the mark.
      logo: { alt: "Prelude", src: "img/logo.svg" },
      items: [
        { type: "docSidebar", sidebarId: "docs", position: "right", label: "Docs" },
        {
          href: `https://github.com/${organizationName}/${projectName}`,
          position: "right",
          className: "navbar-github",
          "aria-label": "Prelude on GitHub",
        },
      ],
    },
    footer: {
      style: "dark",
      // No mark and no links. The wordmark is already at the top of every page,
      // and the documentation and the repository are both one click away in the
      // menu bar — a footer that repeats them is a second menu.
      copyright: `© ${new Date().getFullYear()} Christopher Lupp · Apache-2.0`,
    },
    prism: {
      theme: prismThemes.vsDark,
      darkTheme: prismThemes.vsDark,
      additionalLanguages: ["bash", "json"],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
