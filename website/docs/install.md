---
id: install
title: Install
---

# Install

Download the installer for your computer from the
[latest stable release](https://github.com/chrislupp/Prelude/releases/latest).
Expand **Assets** to see all files. If you want a beta, look for
**Pre-release** on the [releases page](https://github.com/chrislupp/Prelude/releases).

## System requirements

| Platform | Needs |
| --- | --- |
| macOS | macOS 12 (Monterey) or newer, on Apple silicon. Intel Macs are not supported. |
| Windows | Windows 10 or newer, 64-bit. |
| Linux | A current 64-bit distribution that can run an AppImage — Ubuntu 22.04 and newer are what the builds are tested against. |

## macOS

1. Download **`Prelude-<version>-arm64.dmg`**.
2. Open it and drag **Prelude** into your **Applications** folder.
3. Eject the disk image and launch Prelude from Applications.

## Windows

1. Download **`Prelude-Setup-<version>.exe`**.
2. Open the installer. The Windows build is unsigned, so Windows may show a SmartScreen warning. Check that you downloaded the installer from Prelude’s GitHub release page.
3. Choose whether to install for yourself or for everyone on the machine. Installing for everyone requires administrator rights.
4. Choose the install folder or accept the suggested one.

## Linux

In a terminal, open the folder containing the AppImage. Replace the filename
in both commands with the one you downloaded.

```bash
chmod +x Prelude-0.9.0.AppImage
./Prelude-0.9.0.AppImage
```

## First launch

**Getting Started** walks you through a practice diagram. Choose **Next**
to try it or **Go to Home** to [explore the editor](./editor.md).
You can return to any exercise from Home under **Tutorials**.

## Updates

To check for a new version, use the app menu.

- **macOS** — *Prelude → Check for Updates…*
- **Windows and Linux** — *Help → Check for Updates…*

A fresh beta installation checks for prereleases. Change **Include prerelease
versions** in **Settings → Updates** to switch channels. Prelude remembers
your choice across upgrades.

*Help → Release Notes* shows the changes in your version. Use
[GitHub Issues](https://github.com/chrislupp/Prelude/issues) to report a problem.
Remove sensitive information from any examples before posting.

## Uninstall

| Platform | How |
| --- | --- |
| macOS | Move **Prelude** from Applications to the Trash. |
| Windows | *Settings → Apps → Installed apps → Prelude → Uninstall*. |
| Linux | Delete the `.AppImage` file. |

Your diagram files stay where you saved them. The desktop app keeps your
library, saved styles, and recent file list in the `.prelude` folder in
your home directory. Keep that folder if you plan to reinstall.
