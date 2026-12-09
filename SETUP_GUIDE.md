# ANWAR AI TRADING BOT — Complete Installation & Exness MT5 Setup Guide

## 1. Architecture Overview
- **Backend Server (`server.ts`, `server/`)**: Express + WebSocket (`ws`) + SQLite (`database/schema.sql`), scrypt password hashing, HMAC-SHA256 Bearer auth, real-time indicator engine (`EMA 20/50/200`, `RSI 14`, `MACD`, `ATR 14`, Support/Resistance), risk guard, and MT5 EA REST bridge.
- **MT5 Expert Advisor (`mt5_ea/AnwarAITradingBot.mq5`)**: Runs directly inside Exness MetaTrader 5 (desktop or Windows VPS) and stays active independently even when your phone/app is closed.
- **Android Application (`flutter_app/`)**: Flutter Android client + responsive web terminal with automated GitHub Actions APK build (`.github/workflows/build_android_apk.yml`).

---

## 2. Start & Test on Exness DEMO First
1. Open **Exness Personal Area** and create a **MetaTrader 5 Demo Account** (`Exness-MT5Trial`).
2. Sign up inside **ANWAR AI TRADING BOT** -> **Account** tab (all accounts start in **DEMO** mode; Real-money execution remains locked until explicitly confirmed by the account owner).
3. Go to **Settings** -> **Exness MT5 Expert Advisor Connection**:
   - Enter your Exness server (e.g. `Exness-MT5Trial`) and MT5 Login number.
   - Click **Generate New MT5 EA API Key** and copy the key shown once.

---

## 3. Install & Connect MT5 Expert Advisor (`AnwarAITradingBot.mq5`)
1. Open **Exness MetaTrader 5** -> **File** -> **Open Data Folder** -> `MQL5/Experts/`.
2. Download `AnwarAITradingBot.mq5` from the app's **Settings** tab (or copy `mt5_ea/AnwarAITradingBot.mq5`) into `MQL5/Experts/`.
3. Open **MetaEditor** (`F4`), open `AnwarAITradingBot.mq5`, and click **Compile** (`F7`).
4. In MT5, go to **Tools** -> **Options** -> **Expert Advisors**:
   - Check **Allow algorithmic trading**.
   - Check **Allow WebRequest for listed URL** and add your backend HTTPS URL (e.g. `https://ais-pre-thcq77jquebg72mpjqoo2l-906582458571.europe-west2.run.app`).
5. Drag **AnwarAITradingBot** onto an `XAUUSD` M15 chart:
   - Set `InpBackendUrl` to your backend HTTPS URL.
   - Set `InpMt5ApiKey` to the API key copied from Settings.
   - Verify `Experts` tab prints `ANWAR AI TRADING BOT EA initialized`.

---

## 4. Build Android APK Automatically via GitHub Actions
1. Push this repository to GitHub (`main` branch).
2. Open the **Actions** tab -> **Build ANWAR AI TRADING BOT Android APK**.
3. Run workflow (optionally providing your deployed `api_base_url`).
4. Download the compiled `app-release.apk` artifact and install on Android.

---

## 5. Backtesting & Forward-Testing Before Real Capital
1. Open **Analytics** -> **Historical Strategy Backtester** to measure Win Rate, Profit Factor, and Max Drawdown on `XAUUSD`, `BTCUSD`, and major Forex pairs using your active risk parameters.
2. Run forward testing on your **Exness DEMO** account for at least 2–4 weeks and inspect actual closed trades in **History** and **Analytics**.
3. Only after verifying stable results, switch **Settings -> Account Execution Mode** to **REAL** and explicitly check the account-owner confirmation box.
