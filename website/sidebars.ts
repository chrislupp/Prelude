// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { SidebarsConfig } from "@docusaurus/plugin-content-docs";

const sidebars: SidebarsConfig = {
  docs: [
    "intro",
    "install",
    "quick-start",
    {
      type: "category",
      label: "Building a diagram",
      collapsed: false,
      items: ["elements", "connections", "processes", "element-types", "problems"],
    },
    {
      type: "category",
      label: "Output",
      collapsed: false,
      items: ["styling", "exporting", "file-format"],
    },
    "keyboard-shortcuts",
  ],
};

export default sidebars;
