/*
    Prelude: An augmented N2 diagram editor for multidisciplinary design
    optimization

    SPDX-License-Identifier: Apache-2.0
    Copyright 2026 Christopher Lupp

    Licensed under the Apache License, Version 2.0 (the "License");
    you may not use this file except in compliance with the License.
    You may obtain a copy of the License at

        http://www.apache.org/licenses/LICENSE-2.0

    Unless required by applicable law or agreed to in writing, software
    distributed under the License is distributed on an "AS IS" BASIS,
    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
    See the License for the specific language governing permissions and
    limitations under the License.

    Distribution A: This work has been cleared for public release, distribution
    unlimited, case number: AFRL-2026-2487.

    The views expressed are those of the authors and do not reflect the
    official guidance or position of the United States Government, the
    Department of Defense or of the United States Air Force.

    Statement from DoD: The Appearance of external hyperlinks does not
    constitute endorsement by the United States Department of Defense (DoD) of
    the linked websites, of the information, products, or services contained
    therein. The DoD does not exercise any editorial, security, or other
    control over the information you may find at these locations.
*/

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
