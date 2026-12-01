#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Сборка Психеи на Electron для macOS (M1) и Windows.

После сборки macOS-бандла удаляет ключ ElectronAsarIntegrity из Info.plist:
electron-builder записывает туда хеш app.asar, и при пересборке он
перестаёт совпадать — Electron тогда молча завершается, не открывая окно.
"""

import json
import os
import plistlib
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
NODE_BIN = "/tmp/node-v22.14.0-darwin-arm64/bin"
ENV = dict(os.environ)
ENV["PATH"] = NODE_BIN + ":" + ENV.get("PATH", "")
ENV.pop("ELECTRON_RUN_AS_NODE", None)


def run(cmd, **kw):
    print("$", " ".join(cmd) if isinstance(cmd, list) else cmd)
    return subprocess.run(cmd, env=ENV, **kw)


def fix_plist(app_path):
    """Убирает ElectronAsarIntegrity, из-за которого приложение не стартует."""
    plist = os.path.join(app_path, "Contents", "Info.plist")
    if not os.path.exists(plist):
        print("  Info.plist не найден:", plist)
        return
    with open(plist, "rb") as fh:
        data = plistlib.load(fh)
    if "ElectronAsarIntegrity" in data:
        del data["ElectronAsarIntegrity"]
        with open(plist, "wb") as fh:
            plistlib.dump(data, fh)
        print("  убран ElectronAsarIntegrity")
    else:
        print("  ElectronAsarIntegrity отсутствует")


def codesign_adhoc(app_path):
    """Переподписывает ad-hoc после правки Info.plist."""
    run(["codesign", "--force", "--deep", "--sign", "-", app_path],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print("  переподписано ad-hoc")


def build_mac():
    r = run([os.path.join(HERE, "node_modules", ".bin", "electron-builder"),
             "--mac", "--arm64"], cwd=HERE)
    if r.returncode != 0:
        return r.returncode
    app = os.path.join(HERE, "dist", "mac-arm64", "Психея.app")
    if os.path.exists(app):
        fix_plist(app)
        codesign_adhoc(app)
    return 0


def build_win():
    return run([os.path.join(HERE, "node_modules", ".bin", "electron-builder"),
                "--win", "--x64"], cwd=HERE).returncode


def build_dmg():
    """Пересобирает DMG из уже исправленного .app."""
    r = run([os.path.join(HERE, "node_modules", ".bin", "electron-builder"),
             "--mac", "dmg", "--arm64", "--prepackaged",
             os.path.join(HERE, "dist", "mac-arm64", "Психея.app")], cwd=HERE)
    return r.returncode


def main():
    what = sys.argv[1] if len(sys.argv) > 1 else "all"
    code = 0
    if what in ("all", "mac"):
        code = build_mac()
        if code == 0:
            build_dmg()
    if what in ("all", "win"):
        code = code or build_win()
    print("готово, код:", code)
    return code


if __name__ == "__main__":
    raise SystemExit(main())
