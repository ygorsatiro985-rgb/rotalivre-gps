#!/usr/bin/env bash
set -euo pipefail

# Build local do APK Android (RotaLivre) usando Capacitor
# Requisitos: Node.js 22+, Java 21, Android SDK configurado em ANDROID_HOME

echo "1/5 Instalando dependências..."
npm install --legacy-peer-deps

echo "2/5 Compilando frontend (Vite)..."
npm run build

echo "3/5 Preparando projeto Capacitor Android..."
npm install --no-save @capacitor/core@^7 @capacitor/cli@^7 @capacitor/android@^7
if [ ! -d "android" ]; then
  npx cap add android
fi

echo "4/5 Configurando permissões Android (GPS, Internet, Microfone, WakeLock)..."
MANIFEST="android/app/src/main/AndroidManifest.xml"
node -e '
  const fs = require("fs");
  const file = process.argv[1];
  let xml = fs.readFileSync(file, "utf8");
  const perms = [
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.ACCESS_COARSE_LOCATION",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.RECORD_AUDIO",
    "android.permission.WAKE_LOCK"
  ];
  for (const p of perms) {
    if (!xml.includes(p)) {
      xml = xml.replace("<application", `    <uses-permission android:name="${p}" />\n    <application`);
    }
  }
  if (!xml.includes("android.hardware.location.gps")) {
    xml = xml.replace("<application", `    <uses-feature android:name="android.hardware.location.gps" android:required="false" />\n    <application`);
  }
  fs.writeFileSync(file, xml, "utf8");
' "$MANIFEST"

npx cap sync android

echo "5/5 Compilando APK debug..."
cd android
chmod +x gradlew
./gradlew assembleDebug --no-daemon
cp app/build/outputs/apk/debug/app-debug.apk ../RotaLivre-debug.apk
echo "Pronto! APK gerado em: RotaLivre-debug.apk"
