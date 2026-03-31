# FBS Browser Scalper Full v3

Automated scalping bot for FBS broker using Node.js and Playwright.
Opens a **visible Chrome browser** so you can watch every click.

---

## Quick Start (5 steps)

### Step 1: Install Node.js

Download and install Node.js (v18 or newer) from:
https://nodejs.org/

To check if you already have it, open a terminal and type:
```
node --version
```
You should see something like `v18.x.x` or `v20.x.x`.

### Step 2: Unzip and open terminal

1. Unzip `FBS_Browser_Scalper_Full.zip` to any folder
2. Open a terminal (Command Prompt or PowerShell on Windows)
3. Navigate to the folder:
```
cd path\to\FBS_Browser_Scalper_Full
```

### Step 3: Install dependencies

Run these two commands:
```
npm install
npx playwright install chromium
```

### Step 4: Create your .env file

1. In the project folder, find `.env.example`
2. Make a copy of it and rename the copy to `.env`
3. Open `.env` with Notepad (or any text editor)
4. Fill in your real values:

```
FBS_EMAIL=your-email@example.com
FBS_PASSWORD=your-password
DEMO_ACCOUNT_NAME=Demo1
MAX_RUN_MINUTES=120
PAIR=EURUSD
TIMEFRAME=M1
```

**Important for Windows users:**
- No spaces around the `=` sign
- No quotes around values
- Save the file as `.env` (not `.env.txt`)
- If Windows hides file extensions: rename to `.env.` (with trailing dot) — Windows will remove the trailing dot

### Step 5: Run the bot

```
npm start
```

A Chrome window will open and the bot will:
1. Log into FBS
2. Find your demo account
3. Copy login credentials
4. Open MT5 WebTrader
5. Connect to your account
6. Start the scalping strategy

---

## What the bot does

The bot runs a **continuous trading loop** for the configured duration (default 2 hours).

Every 40-60 seconds, it checks **all 7 strategy conditions**:

| # | Condition | Details |
|---|-----------|---------|
| 1 | EMA Crossover | Fresh 9/21 EMA cross within last 2 bars |
| 2 | EMA Distance | EMAs must be at least 0.5 pips apart |
| 3 | Stochastic | (5,3,3) oversold <20 rising or overbought >80 falling, 2-bar slope |
| 4 | S/R Proximity | Price within 2 pips of support (buy) or resistance (sell), min 2 touches |
| 5 | ATR Volatility | Current candle range > 50% of ATR(14) |
| 6 | Spread | Below pair limit (EURUSD 1.5p, GBPUSD/USDJPY 2.0p) |
| 7 | Session + News | London (7-10 UTC) or Overlap (12-16 UTC), not near news times |

**ALL 7 must pass** before a trade is opened.

### Trade Management

- **Stop Loss**: 5 pips (M1) or 8 pips (M5)
- **Take Profit**: Same as SL (1:1 ratio)
- **Trailing Stop**: When +3 pips profit, SL moves to breakeven +1 pip
- **Time Stop**: Auto-close after 10 minutes if SL/TP not hit
- **Risk**: 0.5% of balance per trade

### Safety Features

- **Daily loss limit**: 3% of balance -> stops trading for the day
- **5 consecutive losses**: Pauses for 30 minutes, then resumes
- **Max 1 open trade** at a time
- **Session filter**: Only trades during London and NY overlap
- **News avoidance**: Skips trading near configured news times

---

## Configuration Reference

All settings are in your `.env` file. Here are the defaults:

| Setting | Default | Description |
|---------|---------|-------------|
| `FBS_EMAIL` | (required) | Your FBS account email |
| `FBS_PASSWORD` | (required) | Your FBS account password |
| `DEMO_ACCOUNT_NAME` | Demo1 | Name or number of your demo account |
| `MAX_RUN_MINUTES` | 120 | How long the bot runs (minutes) |
| `PAIR` | EURUSD | Trading pair (EURUSD, GBPUSD, USDJPY) |
| `TIMEFRAME` | M1 | Chart timeframe (M1 or M5) |
| `RISK_PERCENT` | 0.5 | Risk per trade (% of balance) |
| `MAX_DAILY_LOSS_PERCENT` | 3 | Daily loss limit (% of balance) |
| `MAX_CONSECUTIVE_LOSSES` | 5 | Losses before pausing |
| `CONSEC_LOSS_PAUSE_MINUTES` | 30 | How long to pause after consecutive losses |
| `SL_PIPS_M1` | 5 | Stop loss for M1 timeframe |
| `SL_PIPS_M5` | 8 | Stop loss for M5 timeframe |
| `TRAILING_BREAKEVEN_PIPS` | 3 | Profit threshold to trail SL to BE+1 |
| `TIME_STOP_MINUTES` | 10 | Auto-close trade after this many minutes |
| `EMA_MIN_DISTANCE_PIPS` | 0.5 | Minimum EMA separation |
| `MAX_SPREAD_EURUSD` | 1.5 | Max spread for EURUSD |
| `MAX_SPREAD_GBPUSD` | 2.0 | Max spread for GBPUSD |
| `MAX_SPREAD_USDJPY` | 2.0 | Max spread for USDJPY |
| `NEWS_BLOCK_TIMES` | 08:30,10:00,... | UTC times to avoid (comma-separated) |
| `NEWS_BLOCK_WINDOW_MINUTES` | 5 | Minutes before/after news to skip |

---

## Console Output Example

```
=================================================================
  FBS Browser Scalper Full v3 -- Starting...
=================================================================
  Working directory : C:\Users\Joe\FBS_Browser_Scalper_Full
  .env file path    : C:\Users\Joe\FBS_Browser_Scalper_Full\.env
  .env loaded OK (6 variables)
  FBS_EMAIL         : joe***@gmail.com
  FBS_PASSWORD      : ********* (9 chars)
  DEMO_ACCOUNT_NAME : 105883242
  MAX_RUN_MINUTES   : 30
  PAIR              : EURUSD
  TIMEFRAME         : M1
=================================================================

[12:00:01] start  FBS Browser Scalper Full v3
[12:00:01] browser  Launching visible Chrome browser...
[12:00:03] ok  Browser launched -- you can watch every action
[12:00:03] login  Navigating to FBS login page...
[12:00:08] ok  Logged into FBS
[12:00:10] account  Looking for demo account: 105883242
[12:00:15] ok  WebTrader tab opened
[12:00:20] ok  Chart area detected -- account connected!
[12:00:21] start  Starting trading loop for 30 minutes...

[12:00:55] check  Strategy check #1 (0.6m elapsed, 29.4m remaining)
[12:00:55] skip  No fresh EMA crossover
[12:01:40] check  Strategy check #2 (1.3m elapsed, 28.7m remaining)
[12:01:40] signal  SIGNAL: BUY -- Fresh bull EMA cross | Stoch K=18.5 OS+rising | near S/R
[12:01:42] open  Opened BUY trade #1 @ 1.08500 | SL: 1.08450 | TP: 1.08550 | 0.05 lots
[12:04:15] trail  Trade #1 trailing SL to breakeven+1 pip -> 1.08510
[12:05:30] target  Trade #1 TP hit @ 1.08550
[12:05:30] win  Trade #1 CLOSED with +5.0 pips ($2.50)
```

---

## Troubleshooting

### ".env file NOT FOUND"
Make sure `.env` is in the same folder as `index.js`. On Windows, make sure it's not saved as `.env.txt`.

### "FBS_EMAIL is MISSING"
Your `.env` file exists but the email line is missing or has wrong format. Make sure it looks exactly like:
```
FBS_EMAIL=your@email.com
```
No spaces, no quotes.

### Browser doesn't open
Run `npx playwright install chromium` to install the browser.

### Bot can't find elements on FBS website
FBS may have updated their website. The bot uses multiple fallback selectors, but if FBS changed their layout significantly, selectors may need updating.

---

## Disclaimer

This bot is for **educational purposes and demo accounts only**. Trading involves risk. Use at your own discretion.
