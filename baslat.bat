@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   KIZIL KARANTINA - Tek Tikla Baslatici
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [HATA] Node.js kurulu degil!
    echo Lutfen https://nodejs.org adresinden Node.js 22 LTS indirip kurun.
    echo.
    pause
    exit /b 1
)

for /f "tokens=1,2 delims=v." %%a in ('node -v') do (
    set "NODE_MAJ=%%a"
    set "NODE_MIN=%%b"
)
if %NODE_MAJ% LSS 20 (
    echo [HATA] Node.js surumunuz cok eski. Lutfen Node.js 22 LTS kurun: https://nodejs.org
    pause
    exit /b 1
)
if %NODE_MAJ% EQU 20 if %NODE_MIN% LSS 19 (
    echo [HATA] Node.js surumunuz cok eski. Lutfen Node.js 22 LTS kurun: https://nodejs.org
    pause
    exit /b 1
)

if not exist "node_modules\" (
    echo [1/2] Paketler ilk kez kuruluyor, lutfen bekleyin...
    call npm install --legacy-peer-deps
    if errorlevel 1 (
        echo [HATA] Paket kurulumu basarisiz oldu.
        pause
        exit /b 1
    )
    echo.
)

echo [2/2] Oyun sunucusu baslatiliyor...
echo Tarayici otomatik acilacak (http://localhost:3000^)
echo Ayni Wi-Fi/LAN agindaki arkadaslariniz asagidaki LAN adresinden baglanabilir.
echo Kapatmak icin bu pencereyi kapatin.
echo.

start "" cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3000"
call npm run dev
pause
