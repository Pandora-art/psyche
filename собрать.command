#!/bin/bash
# Сборка приложения «Психея» на этом Mac.
#   ./собрать.command
set -euo pipefail
cd "$(dirname "$0")"
APP="Психея.app"

echo "▸ Собираю бинарник (Swift)"
swiftc -O -o Psyche main.swift

echo "▸ Собираю приложение"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp Info.plist "$APP/Contents/Info.plist"
cp Psyche "$APP/Contents/MacOS/Психея"
cp psyche.html "$APP/Contents/Resources/psyche.html"
[ -f icon.icns ] && cp icon.icns "$APP/Contents/Resources/icon.icns"
chmod +x "$APP/Contents/MacOS/Психея"

echo "▸ Подпись (ad-hoc)"
codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || echo "  (подпись пропущена)"

echo "✓ Готово: $APP"
