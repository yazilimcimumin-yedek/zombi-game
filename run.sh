#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"

echo "============================================"
echo "  KIZIL KARANTINA - Tek Tikla Baslatici"
echo "============================================"
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[HATA] Node.js kurulu degil!"
  echo "Lutfen https://nodejs.org adresinden Node.js 22 LTS indirip kurun."
  read -r -p "Kapatmak icin Enter tusuna basin..." _
  exit 1
fi

NODE_VER=$(node -p "process.versions.node")
NODE_MAJOR=$(node -p "Number(process.versions.node.split('.')[0])")
NODE_MINOR=$(node -p "Number(process.versions.node.split('.')[1])")
if [ "$NODE_MAJOR" -lt 20 ] || { [ "$NODE_MAJOR" -eq 20 ] && [ "$NODE_MINOR" -lt 19 ]; }; then
  echo "[HATA] Node.js surumunuz cok eski: v$NODE_VER"
  echo "Bu oyun Vite 8 kullandigi icin Node.js 20.19+ veya 22 LTS gerektirir."
  echo "Guncellemek icin https://nodejs.org adresini veya nvm komutunu kullanin:"
  echo "  nvm install 22 && nvm use 22"
  read -r -p "Kapatmak icin Enter tusuna basin..." _
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "[1/2] Paketler ilk kez kuruluyor, lutfen bekleyin..."
  npm install --legacy-peer-deps
  echo ""
fi

echo "[2/2] Oyun sunucusu baslatiliyor..."
echo "Tarayici otomatik acilacak (http://localhost:3000)"
echo "Ayni Wi-Fi/LAN agindaki arkadaslariniz asagidaki LAN adresinden baglanabilir."
echo "Kapatmak icin bu pencereyi kapatin veya Ctrl+C basin."
echo ""

# Open default browser after server has a moment to boot
(
  sleep 2.5
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://localhost:3000" >/dev/null 2>&1 || true
  elif command -v open >/dev/null 2>&1; then
    open "http://localhost:3000" >/dev/null 2>&1 || true
  fi
) &

exec npm run dev
