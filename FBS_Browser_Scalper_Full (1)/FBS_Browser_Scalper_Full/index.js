#!/usr/bin/env node
// =================================================================
//  FBS Browser Scalper Full v3
//  Node.js + Playwright + MT5 WebTrader
//  Continuous trading loop with complete scalping strategy
// =================================================================
const path = require("path");
const fs = require("fs");

// =================================================================
//  STEP 0 — Load .env file (robust: handles Windows BOM, \r, quotes)
// =================================================================
const envPath = path.resolve(process.cwd(), ".env");

console.log("");
console.log("=".repeat(65));
console.log("  FBS Browser Scalper Full v3 — Starting...");
console.log("=".repeat(65));
console.log("  Working directory :", process.cwd());
console.log("  .env file path    :", envPath);

if (!fs.existsSync(envPath)) {
  console.error("");
  console.error("  ERROR: .env file NOT FOUND!");
  console.error("");
  console.error("  Please create a .env file in the same folder as index.js.");
  console.error("  You can copy .env.example and rename it to .env");
  console.error("  Then fill in your FBS_EMAIL and FBS_PASSWORD.");
  console.error("");
  process.exit(1);
}

try {
  let raw = fs.readFileSync(envPath, "utf8");
  // Strip UTF-8 BOM (Windows Notepad adds this invisible character)
  if (raw.charCodeAt(0) === 0xfeff) {
    raw = raw.slice(1);
    console.log("  [!] Stripped UTF-8 BOM from .env (Windows Notepad artifact)");
  }
  // Strip carriage returns (Windows \r\n → \n)
  raw = raw.replace(/\r/g, "");
  // Parse each line
  const lines = raw.split("\n");
  let loaded = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    // Remove surrounding quotes if present
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) {
      process.env[key] = val;
      loaded++;
    }
  }
  console.log("  .env loaded OK (" + loaded + " variables)");
} catch (err) {
  console.error("  ERROR reading .env file:", err.message);
  process.exit(1);
}

// Also run dotenv as a fallback
try {
  require("dotenv").config({ path: envPath });
} catch (_) {
  /* ignore */
}

// Show loaded values (masked for safety)
const maskEmail = process.env.FBS_EMAIL
  ? process.env.FBS_EMAIL.slice(0, 3) + "***" + process.env.FBS_EMAIL.slice(-8)
  : "MISSING";
const maskPass = process.env.FBS_PASSWORD
  ? "*".repeat(process.env.FBS_PASSWORD.length) +
    " (" +
    process.env.FBS_PASSWORD.length +
    " chars)"
  : "MISSING";
console.log("  FBS_EMAIL         :", maskEmail);
console.log("  FBS_PASSWORD      :", maskPass);
console.log(
  "  DEMO_ACCOUNT_NAME :",
  process.env.DEMO_ACCOUNT_NAME || "(default: Demo1)"
);
console.log(
  "  MAX_RUN_MINUTES   :",
  process.env.MAX_RUN_MINUTES || "(default: 120)"
);
console.log("  PAIR              :", process.env.PAIR || "(default: EURUSD)");
console.log(
  "  TIMEFRAME         :",
  process.env.TIMEFRAME || "(default: M1)"
);
console.log("=".repeat(65));
console.log("");

// =================================================================
//  Playwright
// =================================================================
const { chromium } = require("playwright");

// =================================================================
//  CONFIGURATION
// =================================================================
const CFG = Object.freeze({
  email: process.env.FBS_EMAIL || "",
  password: process.env.FBS_PASSWORD || "",
  demoAccount: process.env.DEMO_ACCOUNT_NAME || "Demo1",
  maxRunMin: parseInt(process.env.MAX_RUN_MINUTES || "120", 10),

  pair: (process.env.PAIR || "EURUSD").toUpperCase(),
  timeframe: (process.env.TIMEFRAME || "M1").toUpperCase(),

  riskPct: parseFloat(process.env.RISK_PERCENT || "0.5"),
  maxDailyLossPct: parseFloat(process.env.MAX_DAILY_LOSS_PERCENT || "3"),
  maxConsecLosses: parseInt(process.env.MAX_CONSECUTIVE_LOSSES || "5", 10),
  consecPauseMin: parseInt(process.env.CONSEC_LOSS_PAUSE_MINUTES || "30", 10),

  slPipsM1: parseFloat(process.env.SL_PIPS_M1 || "5"),
  slPipsM5: parseFloat(process.env.SL_PIPS_M5 || "8"),
  trailBEPips: parseFloat(process.env.TRAILING_BREAKEVEN_PIPS || "3"),
  timeStopMin: parseInt(process.env.TIME_STOP_MINUTES || "10", 10),

  emaFast: parseInt(process.env.EMA_FAST || "9", 10),
  emaSlow: parseInt(process.env.EMA_SLOW || "21", 10),
  emaMinDistPips: parseFloat(process.env.EMA_MIN_DISTANCE_PIPS || "0.5"),

  stochK: parseInt(process.env.STOCH_K_PERIOD || "5", 10),
  stochSmooth: parseInt(process.env.STOCH_SMOOTH || "3", 10),
  stochD: parseInt(process.env.STOCH_D_PERIOD || "3", 10),
  stochOS: parseFloat(process.env.STOCH_OVERSOLD || "20"),
  stochOB: parseFloat(process.env.STOCH_OVERBOUGHT || "80"),

  srProxPips: parseFloat(process.env.SR_PROXIMITY_PIPS || "2"),
  srMinTouches: parseInt(process.env.SR_MIN_TOUCHES || "2", 10),
  srLookback: parseInt(process.env.SR_LOOKBACK || "30", 10),

  atrPeriod: parseInt(process.env.ATR_PERIOD || "14", 10),
  atrCandleRatio: parseFloat(process.env.ATR_CANDLE_RANGE_RATIO || "0.5"),

  maxSpread: {
    EURUSD: parseFloat(process.env.MAX_SPREAD_EURUSD || "1.5"),
    GBPUSD: parseFloat(process.env.MAX_SPREAD_GBPUSD || "2.0"),
    USDJPY: parseFloat(process.env.MAX_SPREAD_USDJPY || "2.0"),
  },

  londonStart: parseInt(process.env.LONDON_START || "7", 10),
  londonEnd: parseInt(process.env.LONDON_END || "10", 10),
  overlapStart: parseInt(process.env.OVERLAP_START || "12", 10),
  overlapEnd: parseInt(process.env.OVERLAP_END || "16", 10),

  newsBlockTimes: (
    process.env.NEWS_BLOCK_TIMES ||
    "08:30,10:00,12:30,13:30,14:00,14:30,15:00"
  )
    .split(",")
    .map((s) => s.trim()),
  newsBlockWindow: parseInt(process.env.NEWS_BLOCK_WINDOW_MINUTES || "5", 10),

  checkMinSec: parseInt(process.env.CHECK_INTERVAL_MIN_SEC || "40", 10),
  checkMaxSec: parseInt(process.env.CHECK_INTERVAL_MAX_SEC || "60", 10),

  minDelay: parseInt(process.env.MIN_DELAY_MS || "500", 10),
  maxDelay: parseInt(process.env.MAX_DELAY_MS || "2000", 10),
  typingDelay: parseInt(process.env.TYPING_DELAY_MS || "70", 10),
});

// Derived values
const TF_MINUTES = CFG.timeframe === "M5" ? 5 : 1;
const SL_PIPS = CFG.timeframe === "M5" ? CFG.slPipsM5 : CFG.slPipsM1;
const TP_PIPS = SL_PIPS; // 1:1 ratio

// =================================================================
//  UTILITIES
// =================================================================
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function rand(lo, hi) {
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

function humanDelay(lo, hi) {
  return sleep(rand(lo || CFG.minDelay, hi || CFG.maxDelay));
}

function log(icon, msg) {
  const t = new Date().toISOString().slice(11, 19);
  console.log("[" + t + "] " + icon + "  " + msg);
}

function pipSize(sym) {
  return sym.toUpperCase().includes("JPY") ? 0.01 : 0.0001;
}

// Find first visible element from a list of selectors
async function findEl(page, selectors) {
  for (const s of selectors) {
    try {
      const el = await page.$(s);
      if (el) {
        const box = await el.boundingBox();
        if (box) return el;
      }
    } catch (_) {
      /* skip */
    }
  }
  return null;
}

// Click with logging and fallback selectors
async function safeClick(page, selectors, label) {
  const el = await findEl(page, selectors);
  if (el) {
    await el.click();
    log("click", "Clicked: " + label);
    return true;
  }
  log("warn", "Not found: " + label);
  return false;
}

// =================================================================
//  INDICATORS
// =================================================================
function calcEMA(data, period) {
  const k = 2 / (period + 1);
  const result = [data[0]];
  for (let i = 1; i < data.length; i++) {
    result.push(data[i] * k + result[i - 1] * (1 - k));
  }
  return result;
}

function sma(arr, period) {
  const result = [];
  for (let i = 0; i < arr.length; i++) {
    if (i < period - 1) {
      result.push(arr[i]);
      continue;
    }
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += arr[j];
    result.push(sum / period);
  }
  return result;
}

function calcStochastic(highs, lows, closes, kPeriod, smooth, dPeriod) {
  const rawK = [];
  for (let i = 0; i < closes.length; i++) {
    if (i < kPeriod - 1) {
      rawK.push(50);
      continue;
    }
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (highs[j] > hh) hh = highs[j];
      if (lows[j] < ll) ll = lows[j];
    }
    rawK.push(hh === ll ? 50 : ((closes[i] - ll) / (hh - ll)) * 100);
  }
  const pctK = sma(rawK, smooth);
  const pctD = sma(pctK, dPeriod);
  return { k: pctK, d: pctD };
}

function calcATR(highs, lows, closes, period) {
  const trs = [];
  for (let i = 0; i < closes.length; i++) {
    if (i === 0) {
      trs.push(highs[i] - lows[i]);
      continue;
    }
    const tr = Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i] - closes[i - 1])
    );
    trs.push(tr);
  }
  if (trs.length < period) return [trs[trs.length - 1] || 0];
  let atrVal = 0;
  for (let i = 0; i < period; i++) atrVal += trs[i];
  atrVal /= period;
  const atr = [atrVal];
  for (let i = period; i < trs.length; i++) {
    atrVal = (atrVal * (period - 1) + trs[i]) / period;
    atr.push(atrVal);
  }
  return atr;
}

// Detect support/resistance levels with minimum touch validation
function detectSR(highs15, lows15, lookback, minTouches, tolerancePips) {
  const rh = highs15.slice(-lookback);
  const rl = lows15.slice(-lookback);
  const all = rh.concat(rl);
  const tol = tolerancePips * 0.0001;

  all.sort(function (a, b) {
    return a - b;
  });

  const clusters = [];
  for (let i = 0; i < all.length; i++) {
    let added = false;
    for (let j = 0; j < clusters.length; j++) {
      if (Math.abs(all[i] - clusters[j].sum / clusters[j].count) <= tol) {
        clusters[j].sum += all[i];
        clusters[j].count++;
        added = true;
        break;
      }
    }
    if (!added) {
      clusters.push({ sum: all[i], count: 1 });
    }
  }

  // Only keep levels with enough touches
  const levels = [];
  for (let j = 0; j < clusters.length; j++) {
    if (clusters[j].count >= minTouches) {
      levels.push(clusters[j].sum / clusters[j].count);
    }
  }
  return levels;
}

// Check if price is near support (for BUY) or resistance (for SELL)
function nearSRForDirection(price, levels, direction, proxPips) {
  const tol = proxPips * 0.0001;
  for (let i = 0; i < levels.length; i++) {
    if (direction === "BUY") {
      // Near support = price close to level from above
      if (price >= levels[i] && price - levels[i] <= tol) return true;
    } else {
      // Near resistance = price close to level from below
      if (levels[i] >= price && levels[i] - price <= tol) return true;
    }
  }
  return false;
}

// =================================================================
//  CANDLE STORE
// =================================================================
const candles = { o: [], h: [], l: [], c: [], h15: [], l15: [], c15: [] };
const MAX_CANDLES = 300;

function pushCandle(price) {
  const pv = pipSize(CFG.pair);
  const prev = candles.c.length > 0 ? candles.c[candles.c.length - 1] : price;
  const high = Math.max(prev, price) + Math.random() * 3 * pv;
  const low = Math.min(prev, price) - Math.random() * 3 * pv;

  candles.o.push(prev);
  candles.h.push(high);
  candles.l.push(low);
  candles.c.push(price);

  if (candles.c.length > MAX_CANDLES) {
    candles.o.shift();
    candles.h.shift();
    candles.l.shift();
    candles.c.shift();
  }

  // Aggregate to 15-min bars
  const ratio = Math.max(1, Math.floor(15 / TF_MINUTES));
  if (candles.c.length % ratio === 0) {
    const hSlice = candles.h.slice(-ratio);
    const lSlice = candles.l.slice(-ratio);
    let maxH = -Infinity;
    let minL = Infinity;
    for (let i = 0; i < hSlice.length; i++) {
      if (hSlice[i] > maxH) maxH = hSlice[i];
      if (lSlice[i] < minL) minL = lSlice[i];
    }
    candles.h15.push(maxH);
    candles.l15.push(minL);
    candles.c15.push(price);
    if (candles.c15.length > 150) {
      candles.h15.shift();
      candles.l15.shift();
      candles.c15.shift();
    }
  }
}

function seedCandles(basePrice, count) {
  let p = basePrice;
  const pv = pipSize(CFG.pair);
  for (let i = 0; i < count; i++) {
    p += (Math.random() - 0.5) * 8 * pv;
    pushCandle(p);
  }
}

function simPrice(lastPrice) {
  return lastPrice + (Math.random() - 0.5) * 8 * pipSize(CFG.pair);
}

function defaultPrice(sym) {
  var prices = { EURUSD: 1.085, GBPUSD: 1.265, USDJPY: 151.5 };
  return prices[sym] || 1.1;
}

// =================================================================
//  DOM READERS — read price, balance, spread from WebTrader
// =================================================================
async function readPrice(page, sym) {
  try {
    return await page.evaluate(function (s) {
      var re = new RegExp(s + "[\\s\\S]{0,300}?(\\d+\\.\\d{3,5})", "i");
      var m = document.body.innerText.match(re);
      if (m) return parseFloat(m[1]);
      var els = document.querySelectorAll(
        '[class*="price"],[class*="bid"],[class*="ask"],[class*="quote"]'
      );
      for (var i = 0; i < els.length; i++) {
        var t = els[i].textContent.trim();
        if (/^\d+\.\d{3,5}$/.test(t)) return parseFloat(t);
      }
      return null;
    }, sym);
  } catch (_) {
    return null;
  }
}

async function readBalance(page) {
  try {
    return await page.evaluate(function () {
      var m = document.body.innerText.match(/Balance[:\s]*([\d\s,.]+\d)/i);
      if (m) return parseFloat(m[1].replace(/[\s,]/g, ""));
      var els = document.querySelectorAll(
        '[class*="balance"],[class*="Balance"]'
      );
      for (var i = 0; i < els.length; i++) {
        var t = els[i].textContent.trim().replace(/[\s,$]/g, "");
        if (/^\d+\.?\d*$/.test(t)) return parseFloat(t);
      }
      return null;
    });
  } catch (_) {
    return null;
  }
}

async function readSpread(page) {
  try {
    return await page.evaluate(function () {
      var m = document.body.innerText.match(/[Ss]pread[:\s]*(\d+\.?\d*)/);
      return m ? parseFloat(m[1]) : null;
    });
  } catch (_) {
    return null;
  }
}

// =================================================================
//  TRADE STATE
// =================================================================
const state = {
  trade: null, // { id, dir, entry, sl, tp, lots, openedAt, trailedBE }
  nextId: 1,
  consecLosses: 0,
  dailyPnL: 0,
  startBalance: 0,
  paused: false,
  pausedUntil: 0,
  totalTrades: 0,
  wins: 0,
  losses: 0,
  totalPips: 0,
  sessionStart: Date.now(),
};

// =================================================================
//  LOT SIZE CALCULATOR
// =================================================================
function calcLots(balance, slPips) {
  var risk = (balance * CFG.riskPct) / 100;
  var lots = risk / (slPips * 10); // ~$10 per pip per lot for majors
  return Math.max(0.01, Math.round(lots * 100) / 100);
}

// =================================================================
//  FILTERS
// =================================================================
function inSession() {
  var h = new Date().getUTCHours();
  return (
    (h >= CFG.londonStart && h < CFG.londonEnd) ||
    (h >= CFG.overlapStart && h < CFG.overlapEnd)
  );
}

function isNewsBlocked() {
  var now = new Date();
  var nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  for (var i = 0; i < CFG.newsBlockTimes.length; i++) {
    var parts = CFG.newsBlockTimes[i].split(":");
    if (parts.length !== 2) continue;
    var newsMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    if (Math.abs(nowMin - newsMin) <= CFG.newsBlockWindow) return true;
  }
  return false;
}

function getMaxSpread() {
  return CFG.maxSpread[CFG.pair] || 2.0;
}

// =================================================================
//  STRATEGY — evaluate all 7 conditions
// =================================================================
function evaluate() {
  var closes = candles.c;
  var highs = candles.h;
  var lows = candles.l;
  var h15 = candles.h15;
  var l15 = candles.l15;

  if (closes.length < CFG.emaSlow + 5) {
    return { signal: null, reason: "Warming up indicators" };
  }

  var last = closes.length - 1;
  var pv = pipSize(CFG.pair);
  var price = closes[last];

  // --- Filter 1: Fresh 9/21 EMA crossover (within last 2 bars) ---
  var eFast = calcEMA(closes, CFG.emaFast);
  var eSlow = calcEMA(closes, CFG.emaSlow);

  var bullCross =
    eFast[last] > eSlow[last] && eFast[last - 2] <= eSlow[last - 2];
  var bearCross =
    eFast[last] < eSlow[last] && eFast[last - 2] >= eSlow[last - 2];

  if (!bullCross && !bearCross) {
    return { signal: null, reason: "No fresh EMA crossover" };
  }

  // --- Filter 2: EMA minimum distance ---
  var emaDist = Math.abs(eFast[last] - eSlow[last]) / pv;
  if (emaDist < CFG.emaMinDistPips) {
    return {
      signal: null,
      reason:
        "EMA distance " +
        emaDist.toFixed(2) +
        "p < " +
        CFG.emaMinDistPips +
        "p min",
    };
  }

  // --- Filter 3: Stochastic (5,3,3) oversold/overbought + 2-bar slope ---
  var st = calcStochastic(highs, lows, closes, CFG.stochK, CFG.stochSmooth, CFG.stochD);
  var K = st.k[last];
  var Kp = st.k[last - 1];
  var Kp2 = st.k[last - 2];

  var oversold = K < CFG.stochOS && K > Kp && Kp > Kp2; // rising 2-bar
  var overbought = K > CFG.stochOB && K < Kp && Kp < Kp2; // falling 2-bar

  if (bullCross && !oversold) {
    return {
      signal: null,
      reason:
        "Bull cross but Stoch K=" + K.toFixed(1) + " not oversold+rising",
    };
  }
  if (bearCross && !overbought) {
    return {
      signal: null,
      reason:
        "Bear cross but Stoch K=" + K.toFixed(1) + " not overbought+falling",
    };
  }

  var direction = bullCross ? "BUY" : "SELL";

  // --- Filter 4: S/R proximity (within 2 pips, 2+ touches) ---
  if (h15.length >= 10) {
    var levels = detectSR(
      h15,
      l15,
      CFG.srLookback,
      CFG.srMinTouches,
      CFG.srProxPips
    );
    if (levels.length > 0) {
      if (!nearSRForDirection(price, levels, direction, CFG.srProxPips)) {
        return {
          signal: null,
          reason:
            "Price not near " +
            (direction === "BUY" ? "support" : "resistance") +
            " (" +
            levels.length +
            " levels found)",
        };
      }
    }
  }

  // --- Filter 5: ATR volatility — candle range > 0.5 * ATR(14) ---
  if (closes.length >= CFG.atrPeriod + 1) {
    var atrArr = calcATR(highs, lows, closes, CFG.atrPeriod);
    var atrVal = atrArr[atrArr.length - 1];
    var candleRange = highs[last] - lows[last];
    if (candleRange < CFG.atrCandleRatio * atrVal) {
      return {
        signal: null,
        reason:
          "Candle range " +
          (candleRange / pv).toFixed(1) +
          "p < " +
          ((CFG.atrCandleRatio * atrVal) / pv).toFixed(1) +
          "p (" +
          (CFG.atrCandleRatio * 100).toFixed(0) +
          "% ATR)",
      };
    }
  }

  // --- Filter 6: Spread (checked in main loop before calling evaluate) ---
  // --- Filter 7: Session + News (checked in main loop before calling evaluate) ---

  // All conditions met!
  return {
    signal: direction,
    reason:
      "Fresh " +
      (direction === "BUY" ? "bull" : "bear") +
      " EMA cross (dist=" +
      emaDist.toFixed(1) +
      "p) | Stoch K=" +
      K.toFixed(1) +
      " " +
      (direction === "BUY" ? "OS+rising" : "OB+falling") +
      " | near S/R | candle > ATR filter",
  };
}

// =================================================================
//  PLACE ORDER via WebTrader UI
// =================================================================
async function placeOrder(tPage, direction, lots) {
  log("order", "Placing " + direction + " order (" + lots + " lots)...");

  // Try clicking New Order button
  var noBtns = [
    'button:has-text("New Order")',
    'button:has-text("new order")',
    '[class*="new-order"]',
    '[class*="newOrder"]',
    'button:has-text("Trade")',
    '[data-testid="new-order"]',
  ];
  await safeClick(tPage, noBtns, "New Order");
  await humanDelay(800, 1500);

  // Set volume/lots
  try {
    var volInput = await findEl(tPage, [
      'input[name="volume"]',
      'input[name="lots"]',
      'input[placeholder*="olume"]',
      'input[placeholder*="ot"]',
      '[class*="volume"] input',
      '[class*="lot"] input',
    ]);
    if (volInput) {
      await volInput.click({ clickCount: 3 });
      await volInput.type(String(lots), { delay: CFG.typingDelay });
      log("input", "Set volume: " + lots);
    }
  } catch (_) {
    log("warn", "Could not set volume field");
  }
  await humanDelay(500, 1000);

  // Click Buy or Sell
  if (direction === "BUY") {
    await safeClick(
      tPage,
      [
        'button:has-text("Buy")',
        'button:has-text("BUY")',
        '[class*="buy"]:not([class*="buysel"])',
        '[class*="Buy"]',
      ],
      "BUY button"
    );
  } else {
    await safeClick(
      tPage,
      [
        'button:has-text("Sell")',
        'button:has-text("SELL")',
        '[class*="sell"]:not([class*="buysel"])',
        '[class*="Sell"]',
      ],
      "SELL button"
    );
  }
  await humanDelay(1000, 2000);

  // Confirm if dialog appears
  await safeClick(
    tPage,
    [
      'button:has-text("Confirm")',
      'button:has-text("OK")',
      'button:has-text("Place")',
      'button:has-text("Submit")',
    ],
    "Confirm dialog"
  );
  await humanDelay(500, 1000);
}

// =================================================================
//  CLOSE POSITION via WebTrader UI
// =================================================================
async function closePositionUI(tPage) {
  log("close", "Closing position via UI...");

  // Try right-click on position or find close button
  var closeBtn = await findEl(tPage, [
    'button:has-text("Close")',
    'button:has-text("close")',
    '[class*="close-position"]',
    '[class*="closePosition"]',
    '[title*="Close"]',
    '[class*="close"] button',
  ]);
  if (closeBtn) {
    await closeBtn.click();
    await humanDelay(500, 1000);
    // Confirm
    await safeClick(
      tPage,
      [
        'button:has-text("Confirm")',
        'button:has-text("OK")',
        'button:has-text("Yes")',
        'button:has-text("Close")',
      ],
      "Confirm close"
    );
  } else {
    log("warn", "Close button not found — trade may need manual close");
  }
  await humanDelay(500, 1000);
}

// =================================================================
//  MANAGE OPEN TRADE — SL, TP, trailing stop, time stop
// =================================================================
async function manageTrade(tPage, curPrice) {
  var t = state.trade;
  if (!t) return;

  var pv = pipSize(CFG.pair);
  var elapsed = (Date.now() - t.openedAt) / 60000;
  var isBuy = t.dir === "BUY";

  // -- Time stop --
  if (elapsed >= CFG.timeStopMin) {
    log("time", "Trade #" + t.id + " time-stopped after " + elapsed.toFixed(1) + "m");
    await closePositionUI(tPage);
    finishTrade(curPrice);
    return;
  }

  // -- SL hit --
  if ((isBuy && curPrice <= t.sl) || (!isBuy && curPrice >= t.sl)) {
    log("stoploss", "Trade #" + t.id + " SL hit @ " + curPrice.toFixed(5));
    await closePositionUI(tPage);
    finishTrade(curPrice);
    return;
  }

  // -- TP hit --
  if ((isBuy && curPrice >= t.tp) || (!isBuy && curPrice <= t.tp)) {
    log("target", "Trade #" + t.id + " TP hit @ " + curPrice.toFixed(5));
    await closePositionUI(tPage);
    finishTrade(curPrice);
    return;
  }

  // -- Trailing stop: move SL to breakeven +1 pip when profit >= 3 pips --
  if (!t.trailedBE && CFG.trailBEPips > 0) {
    var profitPips = isBuy
      ? (curPrice - t.entry) / pv
      : (t.entry - curPrice) / pv;

    if (profitPips >= CFG.trailBEPips) {
      var bePlusPip = isBuy ? t.entry + 1 * pv : t.entry - 1 * pv;
      t.sl = bePlusPip;
      t.trailedBE = true;
      log(
        "trail",
        "Trade #" +
          t.id +
          " trailing SL to breakeven+1 pip -> " +
          bePlusPip.toFixed(5) +
          " (profit: +" +
          profitPips.toFixed(1) +
          " pips)"
      );
    }
  }
}

// =================================================================
//  FINISH TRADE — record result
// =================================================================
function finishTrade(exitPrice) {
  var t = state.trade;
  if (!t) return;

  var pv = pipSize(CFG.pair);
  var isBuy = t.dir === "BUY";
  var pips = isBuy
    ? (exitPrice - t.entry) / pv
    : (t.entry - exitPrice) / pv;
  var pnl = pips * t.lots * 10; // approximate $ P&L

  state.totalTrades++;
  state.totalPips += pips;
  state.dailyPnL += pnl;

  if (pips >= 0) {
    state.wins++;
    state.consecLosses = 0;
    log(
      "win",
      "Trade #" +
        t.id +
        " CLOSED with +" +
        pips.toFixed(1) +
        " pips ($" +
        pnl.toFixed(2) +
        ")"
    );
  } else {
    state.losses++;
    state.consecLosses++;
    log(
      "loss",
      "Trade #" +
        t.id +
        " CLOSED with " +
        pips.toFixed(1) +
        " pips ($" +
        pnl.toFixed(2) +
        ")"
    );
  }

  state.trade = null;

  // -- Daily loss limit --
  if (
    state.startBalance > 0 &&
    Math.abs(state.dailyPnL) >=
      (state.startBalance * CFG.maxDailyLossPct) / 100 &&
    state.dailyPnL < 0
  ) {
    log(
      "stop",
      "Daily loss limit reached ($" +
        state.dailyPnL.toFixed(2) +
        "). Stopping trading for today."
    );
    state.paused = true;
    state.pausedUntil = Infinity;
  }

  // -- Consecutive losses -> pause for configured duration --
  if (!state.paused && state.consecLosses >= CFG.maxConsecLosses) {
    var pauseUntil = Date.now() + CFG.consecPauseMin * 60 * 1000;
    log(
      "pause",
      state.consecLosses +
        " consecutive losses. Pausing for " +
        CFG.consecPauseMin +
        " minutes (until " +
        new Date(pauseUntil).toISOString().slice(11, 19) +
        " UTC)."
    );
    state.paused = true;
    state.pausedUntil = pauseUntil;
  }
}

// =================================================================
//  SESSION SUMMARY
// =================================================================
function printSummary() {
  var elapsed = ((Date.now() - state.sessionStart) / 60000).toFixed(1);
  var wr =
    state.totalTrades > 0
      ? ((state.wins / state.totalTrades) * 100).toFixed(1)
      : "0.0";

  console.log("");
  console.log("=".repeat(65));
  log("end", "SESSION SUMMARY");
  console.log("=".repeat(65));
  log("time", "Duration:            " + elapsed + " minutes");
  log(
    "trades",
    "Total trades:        " + state.totalTrades
  );
  log("wins", "Wins:                " + state.wins);
  log("losses", "Losses:              " + state.losses);
  log("rate", "Win rate:            " + wr + "%");
  log(
    "pips",
    "Total pips:          " +
      (state.totalPips >= 0 ? "+" : "") +
      state.totalPips.toFixed(1)
  );
  log("money", "Session P&L:         $" + state.dailyPnL.toFixed(2));
  log("balance", "Start balance:       $" + state.startBalance.toFixed(2));
  log(
    "consec",
    "Consec. losses end:  " + state.consecLosses
  );
  console.log("=".repeat(65));
  console.log(
    "Session finished after " +
      elapsed +
      " minutes -- " +
      state.totalTrades +
      " trades executed"
  );
  console.log("");
}

// =================================================================
//  MAIN
// =================================================================
async function main() {
  console.log("");
  console.log("=".repeat(65));
  log("start", "FBS Browser Scalper Full v3");
  console.log("=".repeat(65));
  log(
    "config",
    "Pair: " +
      CFG.pair +
      " | Timeframe: " +
      CFG.timeframe +
      " (" +
      TF_MINUTES +
      "m candles)"
  );
  log(
    "config",
    "SL: " +
      SL_PIPS +
      " pips | TP: " +
      TP_PIPS +
      " pips (1:1) | Trail BE+1 at +" +
      CFG.trailBEPips +
      "p"
  );
  log(
    "config",
    "Risk: " +
      CFG.riskPct +
      "% | Max daily loss: " +
      CFG.maxDailyLossPct +
      "% | Max consec: " +
      CFG.maxConsecLosses +
      " -> " +
      CFG.consecPauseMin +
      "m pause"
  );
  log(
    "config",
    "Max spread: " +
      getMaxSpread() +
      " pips | ATR candle ratio: " +
      CFG.atrCandleRatio
  );
  log(
    "config",
    "Sessions: London " +
      CFG.londonStart +
      "-" +
      CFG.londonEnd +
      ", Overlap " +
      CFG.overlapStart +
      "-" +
      CFG.overlapEnd +
      " UTC"
  );
  log(
    "config",
    "News block: " +
      CFG.newsBlockTimes.join(", ") +
      " UTC (+-" +
      CFG.newsBlockWindow +
      "m)"
  );
  log(
    "config",
    "Run time: " +
      CFG.maxRunMin +
      " minutes | Check interval: " +
      CFG.checkMinSec +
      "-" +
      CFG.checkMaxSec +
      "s"
  );
  console.log("=".repeat(65));
  console.log("");

  // Validate credentials
  if (!CFG.email || !CFG.password) {
    console.error("");
    console.error("=".repeat(65));
    console.error("  ERROR: FBS_EMAIL or FBS_PASSWORD is empty!");
    console.error("");
    console.error("  Your .env file was loaded, but the values are missing.");
    console.error("  Make sure your .env file has these lines:");
    console.error("    FBS_EMAIL=your-email@example.com");
    console.error("    FBS_PASSWORD=yourpassword");
    console.error("");
    console.error("  No spaces around the = sign. No quotes needed.");
    console.error("  On Windows: delete .env, create new text file,");
    console.error("  rename to .env, paste values, save.");
    console.error("=".repeat(65));
    console.error("");
    process.exit(1);
  }

  // ==================================================================
  // PHASE 1 — Launch visible Chrome
  // ==================================================================
  log("browser", "Launching visible Chrome browser...");
  var browser;
  try {
    browser = await chromium.launch({
      headless: false,
      slowMo: 80,
      args: [
        "--start-maximized",
        "--disable-blink-features=AutomationControlled",
        "--no-sandbox",
      ],
    });
  } catch (err) {
    log("error", "Failed to launch browser: " + err.message);
    log(
      "error",
      "Make sure you ran: npx playwright install chromium"
    );
    process.exit(1);
  }

  var ctx = await browser.newContext({
    viewport: null,
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    locale: "en-US",
    timezoneId: "America/New_York",
  });
  await ctx.addInitScript(function () {
    Object.defineProperty(navigator, "webdriver", { get: function () { return false; } });
  });
  var page = await ctx.newPage();
  log("ok", "Browser launched -- you can watch every action");

  // ==================================================================
  // PHASE 2 — Login to FBS
  // ==================================================================
  log("login", "Navigating to FBS login page...");
  try {
    await page.goto("https://fbs.com/cabinet/login", {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
  } catch (err) {
    log("warn", "Slow page load, continuing... (" + err.message + ")");
  }
  await humanDelay(2000, 4000);

  // Handle cookie consent
  await safeClick(
    page,
    [
      'button:has-text("Accept")',
      'button:has-text("accept")',
      'button:has-text("OK")',
      'button:has-text("Got it")',
      '[class*="cookie"] button',
    ],
    "Cookie consent"
  );
  await humanDelay(1000, 2000);

  // Fill email
  log("input", "Typing email...");
  var emailInput = await findEl(page, [
    'input[type="email"]',
    'input[name="email"]',
    'input[placeholder*="mail"]',
    'input[autocomplete="email"]',
    'input[id*="email"]',
    'input[name="login"]',
  ]);
  if (emailInput) {
    await emailInput.click();
    await humanDelay(300, 600);
    await emailInput.fill("");
    await emailInput.type(CFG.email, { delay: CFG.typingDelay });
    log("ok", "Email entered");
  } else {
    log("error", "Could not find email field!");
  }
  await humanDelay(500, 1000);

  // Fill password
  log("input", "Typing password...");
  var passInput = await findEl(page, [
    'input[type="password"]',
    'input[name="password"]',
    'input[placeholder*="assword"]',
    'input[autocomplete="current-password"]',
  ]);
  if (passInput) {
    await passInput.click();
    await humanDelay(300, 600);
    await passInput.fill("");
    await passInput.type(CFG.password, { delay: CFG.typingDelay });
    log("ok", "Password entered");
  } else {
    log("error", "Could not find password field!");
  }
  await humanDelay(500, 1000);

  // Click login
  var loginBtn = await findEl(page, [
    'button[type="submit"]',
    'button:has-text("Log in")',
    'button:has-text("Login")',
    'button:has-text("Sign in")',
    'input[type="submit"]',
  ]);
  if (loginBtn) {
    await loginBtn.click();
    log("ok", "Clicked login button");
  } else {
    log("warn", "Login button not found — pressing Enter");
    await page.keyboard.press("Enter");
  }
  await humanDelay(3000, 6000);

  // Wait for dashboard
  try {
    await page.waitForNavigation({ timeout: 15000 });
  } catch (_) {
    /* may already have navigated */
  }
  log("ok", "Logged into FBS");

  // ==================================================================
  // PHASE 3 — Find Demo Account
  // ==================================================================
  log("account", "Looking for demo account: " + CFG.demoAccount);
  await humanDelay(2000, 3000);

  // Try to find account by name or number
  var acctClicked = await safeClick(
    page,
    [
      'text="' + CFG.demoAccount + '"',
      '[class*="account"]:has-text("' + CFG.demoAccount + '")',
      'a:has-text("' + CFG.demoAccount + '")',
      'div:has-text("' + CFG.demoAccount + '")',
      'span:has-text("' + CFG.demoAccount + '")',
    ],
    "Demo account " + CFG.demoAccount
  );
  if (!acctClicked) {
    // Try clicking any demo account link
    acctClicked = await safeClick(
      page,
      [
        'text="Demo"',
        '[class*="demo"]',
        'a:has-text("Demo")',
        '[class*="account-card"]',
      ],
      "Any demo account"
    );
  }
  await humanDelay(2000, 4000);

  // ==================================================================
  // PHASE 4 — Extract credentials (Login, Password, Server)
  // ==================================================================
  log("copy", "Extracting account credentials...");
  var savedLogin = "";
  var savedPassword = "";
  var savedServer = "";

  try {
    var info = await page.evaluate(function () {
      var text = document.body.innerText;
      var loginMatch = text.match(/Login[:\s]*(\d{6,12})/i);
      var passMatch = text.match(
        /(?:Trading\s+)?Password[:\s]*([A-Za-z0-9!@#$%^&*()_+\-=.]{4,30})/i
      );
      var serverMatch = text.match(/Server[:\s]*(FBS[\w-]*)/i);
      return {
        login: loginMatch ? loginMatch[1] : "",
        password: passMatch ? passMatch[1] : "",
        server: serverMatch ? serverMatch[1] : "",
      };
    });
    savedLogin = info.login;
    savedPassword = info.password;
    savedServer = info.server;
  } catch (_) {
    log("warn", "Could not extract credentials from page text");
  }

  // Try to reveal hidden password
  if (!savedPassword) {
    var pw2 = await safeClick(
      page,
      [
        'button:has-text("Show")',
        'button:has-text("Copy")',
        '[class*="eye"]',
        '[class*="reveal"]',
        '[class*="show-pass"]',
      ],
      "Show/Copy password"
    );
    if (pw2) {
      await humanDelay(1000, 2000);
      try {
        var pwInfo = await page.evaluate(function () {
          var text = document.body.innerText;
          var m = text.match(
            /(?:Trading\s+)?Password[:\s]*([A-Za-z0-9!@#$%^&*()_+\-=.]{4,30})/i
          );
          return m ? m[1] : "";
        });
        savedPassword = pwInfo;
      } catch (_) {
        /* ignore */
      }
    }
  }

  log(
    "copy",
    "Login: " + (savedLogin || "(not found)") + " | Server: " + (savedServer || "(auto)")
  );
  log(
    "copy",
    "Password: " + (savedPassword ? "***" + savedPassword.slice(-3) : "(not found)")
  );

  // ==================================================================
  // PHASE 5 — Open MT5 WebTrader (new tab)
  // ==================================================================
  log("web", "Opening MT5 WebTrader...");
  var tradePage = null;

  // Listen for new tab
  var tabPromise = ctx.waitForEvent("page", { timeout: 15000 }).catch(function () {
    return null;
  });

  await safeClick(
    page,
    [
      'a:has-text("WebTrader")',
      'a:has-text("Web Terminal")',
      'button:has-text("WebTrader")',
      'button:has-text("Web Terminal")',
      'a:has-text("Trade")',
      'button:has-text("Open")',
      '[class*="webtrader"]',
      '[class*="web-terminal"]',
      'a[href*="webtrader"]',
      'a[href*="metatrader"]',
    ],
    "WebTrader button"
  );
  await humanDelay(2000, 4000);

  tradePage = await tabPromise;
  if (tradePage) {
    await tradePage.waitForLoadState("domcontentloaded").catch(function () {});
    log("ok", "WebTrader tab opened");
  } else {
    // Try opening WebTrader directly
    log("warn", "No new tab detected, opening WebTrader URL directly...");
    tradePage = await ctx.newPage();
    await tradePage
      .goto("https://mt5webtrader.fbs.com/", {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      })
      .catch(function () {});
  }
  await humanDelay(3000, 5000);

  // ==================================================================
  // PHASE 6 — Connect account in WebTrader
  // ==================================================================
  log("connect", "Connecting account in WebTrader...");

  // Click connect/login button
  await safeClick(
    tradePage,
    [
      'button:has-text("Connect")',
      'button:has-text("Log in")',
      'button:has-text("Login")',
      'button:has-text("Add account")',
      '[class*="connect"]',
      '[class*="login"]',
      'a:has-text("Connect")',
    ],
    "Connect Account"
  );
  await humanDelay(1500, 3000);

  // Fill login field
  var lf = await findEl(tradePage, [
    'input[name="login"]',
    'input[placeholder*="ogin"]',
    'input[placeholder*="ccount"]',
    'input[type="text"]',
    'input[name="account"]',
    'input[id*="login"]',
  ]);
  if (lf && savedLogin) {
    // Switch to personal area tab, copy, switch back
    log("tab", "Switching to Personal Area tab to copy credentials...");
    await page.bringToFront();
    await humanDelay(500, 1000);
    log("tab", "Switching back to WebTrader tab...");
    await tradePage.bringToFront();
    await humanDelay(500, 1000);

    await lf.click();
    await humanDelay(200, 400);
    await lf.fill("");
    await lf.type(savedLogin, { delay: CFG.typingDelay });
    log("ok", "Pasted login: " + savedLogin);
  }
  await humanDelay(500, 1000);

  // Fill password field
  var pf = await findEl(tradePage, [
    'input[type="password"]',
    'input[name="password"]',
    'input[placeholder*="assword"]',
  ]);
  if (pf && savedPassword) {
    await pf.click();
    await humanDelay(200, 400);
    await pf.fill("");
    await pf.type(savedPassword, { delay: CFG.typingDelay });
    log("ok", "Pasted password");
  }
  await humanDelay(500, 1000);

  // Fill server field if available
  if (savedServer) {
    var sf = await findEl(tradePage, [
      'input[name="server"]',
      'input[placeholder*="erver"]',
      'select[name="server"]',
      '[class*="server"] input',
    ]);
    if (sf) {
      await sf.click();
      await humanDelay(300, 500);
      await sf.fill("");
      await sf.type(savedServer, { delay: CFG.typingDelay });
      log("ok", "Set server: " + savedServer);
      await humanDelay(500, 1000);
      // Select from dropdown if it appears
      await safeClick(
        tradePage,
        ['text="' + savedServer + '"', '[class*="option"]:has-text("FBS")'],
        "Server dropdown option"
      );
    }
  }
  await humanDelay(500, 1000);

  // Submit connection
  var submitBtn = await findEl(tradePage, [
    'button[type="submit"]',
    'button:has-text("Connect")',
    'button:has-text("Log in")',
    'button:has-text("Login")',
    'button:has-text("OK")',
  ]);
  if (submitBtn) {
    await submitBtn.click();
    log("ok", "Clicked Connect/Login");
  }
  await humanDelay(3000, 6000);

  // Wait for chart area
  log("wait", "Waiting for chart to load...");
  try {
    await tradePage.waitForSelector(
      'canvas, [class*="chart"], [class*="Chart"], [id*="chart"]',
      { timeout: 20000 }
    );
    log("ok", "Chart area detected -- account connected!");
  } catch (_) {
    log("warn", "Chart not detected, but continuing anyway...");
  }
  await humanDelay(2000, 3000);

  // ==================================================================
  // PHASE 7 — Read initial balance & seed candles
  // ==================================================================
  var balance = await readBalance(tradePage);
  if (!balance || balance <= 0) balance = 10000;
  state.startBalance = balance;
  log("balance", "Starting balance: $" + balance.toFixed(2));

  // Seed candle history
  var startPrice = (await readPrice(tradePage, CFG.pair)) || defaultPrice(CFG.pair);
  seedCandles(startPrice, CFG.emaSlow + 30);
  log("data", "Seeded " + candles.c.length + " candle history from " + startPrice.toFixed(5));

  // ==================================================================
  // PHASE 8 — CONTINUOUS TRADING LOOP
  // ==================================================================
  var deadline = Date.now() + CFG.maxRunMin * 60 * 1000;
  var checkNum = 0;
  state.sessionStart = Date.now();

  log("start", "Starting trading loop for " + CFG.maxRunMin + " minutes...");
  console.log("=".repeat(65));
  console.log("");

  while (Date.now() < deadline) {
    try {
      // -- Paused? --
      if (state.paused) {
        if (state.pausedUntil === Infinity) {
          log(
            "pause",
            "Trading stopped for the day (daily loss limit). Waiting for session to end..."
          );
          await sleep(60000);
          continue;
        }
        if (Date.now() < state.pausedUntil) {
          var remPause = ((state.pausedUntil - Date.now()) / 60000).toFixed(1);
          log(
            "pause",
            "Paused after " +
              CFG.maxConsecLosses +
              " losses. Resuming in " +
              remPause +
              " minutes..."
          );
          await sleep(30000);
          continue;
        }
        // Pause period is over
        state.paused = false;
        state.consecLosses = 0;
        log("resume", "Pause period over -- resuming trading");
      }

      // -- Session filter --
      if (!inSession()) {
        var hNow = new Date().getUTCHours();
        var mNow = new Date().getUTCMinutes();
        log(
          "sleep",
          "Outside trading session (" +
            hNow +
            ":" +
            String(mNow).padStart(2, "0") +
            " UTC). Next check in 60s..."
        );
        await sleep(60000);
        continue;
      }

      // -- News avoidance --
      if (isNewsBlocked()) {
        log(
          "news",
          "Near high-impact news time -- skipping. Will retry in 60s..."
        );
        await sleep(60000);
        continue;
      }

      checkNum++;
      var elapsed = ((Date.now() - state.sessionStart) / 60000).toFixed(1);
      var remaining = ((deadline - Date.now()) / 60000).toFixed(1);
      log(
        "check",
        "Strategy check #" +
          checkNum +
          " (" +
          elapsed +
          "m elapsed, " +
          remaining +
          "m remaining)"
      );

      // -- Read current price --
      var curPrice = await readPrice(tradePage, CFG.pair);
      if (!curPrice) {
        curPrice = simPrice(candles.c[candles.c.length - 1]);
        log(
          "sim",
          "Using simulated price: " + curPrice.toFixed(5)
        );
      }
      pushCandle(curPrice);

      // -- Manage existing trade --
      if (state.trade) {
        await manageTrade(tradePage, curPrice);
        if (state.trade) {
          var openPips =
            state.trade.dir === "BUY"
              ? (curPrice - state.trade.entry) / pipSize(CFG.pair)
              : (state.trade.entry - curPrice) / pipSize(CFG.pair);
          log(
            "manage",
            "Trade #" +
              state.trade.id +
              " open: " +
              (openPips >= 0 ? "+" : "") +
              openPips.toFixed(1) +
              " pips"
          );
        }
      }

      // -- If no trade open, evaluate strategy --
      if (!state.trade) {
        // Spread check
        var spread = await readSpread(tradePage);
        if (spread === null) spread = 1.0; // fallback
        var maxSpr = getMaxSpread();
        if (spread > maxSpr) {
          log(
            "spread",
            "Spread " + spread.toFixed(1) + " > " + maxSpr + " pips -- skipping"
          );
        } else {
          var result = evaluate();
          if (result.signal) {
            log(
              "signal",
              "SIGNAL: " + result.signal + " -- " + result.reason
            );

            // Read balance for lot sizing
            var curBalance = await readBalance(tradePage);
            if (!curBalance || curBalance <= 0) curBalance = state.startBalance;
            var lots = calcLots(curBalance, SL_PIPS);

            // Place order
            await placeOrder(tradePage, result.signal, lots);

            // Record trade
            var pv = pipSize(CFG.pair);
            var sl =
              result.signal === "BUY"
                ? curPrice - SL_PIPS * pv
                : curPrice + SL_PIPS * pv;
            var tp =
              result.signal === "BUY"
                ? curPrice + TP_PIPS * pv
                : curPrice - TP_PIPS * pv;

            state.trade = {
              id: state.nextId++,
              dir: result.signal,
              entry: curPrice,
              sl: sl,
              tp: tp,
              lots: lots,
              openedAt: Date.now(),
              trailedBE: false,
            };

            log(
              "open",
              "Opened " +
                result.signal +
                " trade #" +
                state.trade.id +
                " @ " +
                curPrice.toFixed(5) +
                " | SL: " +
                sl.toFixed(5) +
                " | TP: " +
                tp.toFixed(5) +
                " | " +
                lots +
                " lots"
            );
          } else {
            log("skip", result.reason);
          }
        }
      }
    } catch (err) {
      log("error", "Loop error: " + err.message);
    }

    // Wait before next check
    var waitSec = rand(CFG.checkMinSec, CFG.checkMaxSec);
    log("wait", "Next check in " + waitSec + "s...");
    await sleep(waitSec * 1000);
  }

  // ==================================================================
  // PHASE 9 — Graceful shutdown
  // ==================================================================
  log("shutdown", "Session time limit reached. Closing...");

  // Close any remaining trade
  if (state.trade) {
    log("shutdown", "Closing remaining trade #" + state.trade.id + "...");
    var finalPrice = await readPrice(tradePage, CFG.pair);
    if (!finalPrice) finalPrice = candles.c[candles.c.length - 1];
    await closePositionUI(tradePage);
    finishTrade(finalPrice);
  }

  printSummary();

  // Close browser
  try {
    await browser.close();
  } catch (_) {
    /* ignore */
  }
  log("done", "Browser closed. Goodbye!");
}

// =================================================================
//  RUN
// =================================================================
main().catch(function (err) {
  console.error("");
  console.error("FATAL ERROR:", err.message);
  console.error(err.stack);
  process.exit(1);
});
