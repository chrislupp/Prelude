---
id: install
title: Install
sidebar_position: 2
---

# Install

The home page offers the build for the machine you are reading on. Every other
file — the macOS zip, the Debian package, and every older version — is on the
[releases page](https://github.com/chrislupp/Prelude/releases).

## System requirements

| Platform | Needs |
| --- | --- |
| macOS | macOS 12 (Monterey) or newer, on Apple silicon. Intel Macs are not supported. |
| Windows | Windows 10 or newer, 64-bit. |
| Linux | A current 64-bit distribution — Ubuntu 22.04 and newer are what the builds are tested against. |

## macOS

1. Download **`Prelude-<version>-arm64.dmg`**.
2. Open it and drag **Prelude** into your **Applications** folder.
3. Eject the disk image and launch Prelude from Applications.

The macOS build is signed with a Developer ID certificate and notarized by
Apple, so it opens without a Gatekeeper warning.

It is built for Apple silicon only. An Intel Mac cannot run it — Rosetta
translates Intel code for Apple silicon, not the reverse.

The **`-arm64-mac.zip`** archive is the same application without the disk image.
It is also the file Prelude's own updater installs from, which is why it appears
in every release.

## Windows

1. Download **`Prelude-Setup-<version>.exe`**.
2. The Windows build is **not code-signed**. SmartScreen will say *"Windows
   protected your PC"* — choose **More info**, then **Run anyway**.
3. Choose whether to install for yourself or for everyone on the machine.
   Installing for everyone asks for administrator rights; installing for
   yourself does not.
4. Choose the install folder, or accept the one offered.

## Linux

### AppImage

```bash
chmod +x Prelude-<version>.AppImage
./Prelude-<version>.AppImage
```

The AppImage needs no installation and is the only Linux build that can update
itself in place.

### Debian package

```bash
sudo apt install ./prelude_<version>_amd64.deb
```

A `.deb` install does not self-update; install the next release over it when one
appears.

## Updates

Prelude checks for updates on its own and tells you when one is ready. You can
also ask at any time:

- **macOS** — *Prelude → Check for Updates…*
- **Windows and Linux** — *Help → Check for Updates…*

Updates install in place on macOS, on Windows, and from the Linux AppImage. A
`.deb` install is updated by installing the newer package.

*Help → Release Notes* opens the release page for the version you are running.

## Uninstall

| Platform | How |
| --- | --- |
| macOS | Move **Prelude** from Applications to the Trash. |
| Windows | *Settings → Apps → Installed apps → Prelude → Uninstall*. |
| Linux (AppImage) | Delete the `.AppImage` file. |
| Linux (deb) | `sudo apt remove prelude` |

Your diagrams are ordinary `.json` files wherever you saved them, and
uninstalling never touches them. The element-type library, the diagram styles
you saved, and the recent-files list live in a `.prelude` folder in your home
directory; no uninstaller removes it, so reinstalling finds your library again.
Delete that folder by hand if you want it gone.
