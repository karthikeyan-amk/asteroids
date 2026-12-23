#!/bin/sh
# Builds dist/Asteroids.app and the zip that goes on the release page.
# Usage: tools/package.sh 1.0.0
set -eu
version=${1:?usage: tools/package.sh VERSION}
cd "$(dirname "$0")/.."
for f in package.blood src/draw.blood; do
    grep -q "\"$version\"" "$f" || { echo "$f does not say version $version" >&2; exit 1; }
done
app=dist/Asteroids.app
rm -rf "$app" dist/icon.iconset
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" dist/icon.iconset

blood build asteroids.main -o "$app/Contents/MacOS/Asteroids"

swift tools/icon.swift dist/icon.png
for s in 16 32 128 256 512; do
    sips -z $s $s dist/icon.png --out dist/icon.iconset/icon_${s}x${s}.png >/dev/null
    sips -z $((s * 2)) $((s * 2)) dist/icon.png --out dist/icon.iconset/icon_${s}x${s}@2x.png >/dev/null
done
iconutil -c icns dist/icon.iconset -o "$app/Contents/Resources/Asteroids.icns"

cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
    <key>CFBundleName</key><string>Asteroids</string>
    <key>CFBundleDisplayName</key><string>Asteroids</string>
    <key>CFBundleIdentifier</key><string>io.github.karthikeyan-amk.asteroids</string>
    <key>CFBundleExecutable</key><string>Asteroids</string>
    <key>CFBundleIconFile</key><string>Asteroids</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleShortVersionString</key><string>$version</string>
    <key>CFBundleVersion</key><string>$version</string>
    <key>LSMinimumSystemVersion</key><string>15.0</string>
    <key>LSArchitecturePriority</key><array><string>arm64</string></array>
    <key>LSApplicationCategoryType</key><string>public.app-category.arcade-games</string>
    <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
plutil -lint "$app/Contents/Info.plist"

# Signed for this build only, not by a registered Apple developer.
codesign --force --sign - "$app"
codesign --verify --strict "$app"

zip="dist/Asteroids-$version-mac-arm64.zip"
rm -f "$zip"
ditto -c -k --keepParent "$app" "$zip"
shasum -a 256 "$zip"
