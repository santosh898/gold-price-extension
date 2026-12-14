(function (root) {
  const TROY_OZ_TO_GRAMS = 31.1034768;
  const TULA_TO_GRAMS = 11.6638;

  const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

  const TV_SCAN_URL = "https://scanner.tradingview.com/global/scan";
  const GOLD_API_URL = "https://api.gold-api.com/price/XAU";
  const FRANKFURTER_URL = "https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR";

  const PURITY_FACTORS = {
    "24kt": 1,
    "22kt": 22 / 24
  };

  const WEIGHT_CONFIG = {
    "1g": { grams: 1, label: "g" },
    "1tula": { grams: TULA_TO_GRAMS, label: "tula" }
  };

  async function fetchFromTradingView() {
    const res = await fetch(TV_SCAN_URL, {
      method: "POST",
      body: JSON.stringify({
        symbols: {
          tickers: ["MCX:GOLD1!", "OANDA:XAUUSD", "FX_IDC:USDINR"],
          query: { types: [] }
        },
        columns: ["name", "close", "change", "description", "update_mode"]
      })
    });

    if (!res.ok) {
      throw new Error(`TradingView HTTP ${res.status}`);
    }

    const json = await res.json();
    const map = {};
    for (const row of json.data || []) {
      const [name, close, change, description, updateMode] = row.d || [];
      map[row.s] = { name, close, change, description, updateMode };
    }
    return map;
  }

  async function fetchFallbackXauUsd() {
    const res = await fetch(GOLD_API_URL);
    if (!res.ok) throw new Error(`gold-api HTTP ${res.status}`);
    const data = await res.json();
    if (typeof data.price !== "number") throw new Error("Invalid gold-api price");
    return data.price;
  }

  async function fetchFallbackUsdInr() {
    const res = await fetch(FRANKFURTER_URL);
    if (!res.ok) throw new Error(`Frankfurter HTTP ${res.status}`);
    const data = await res.json();
    const rate = data?.rates?.INR;
    if (typeof rate !== "number") throw new Error("Invalid Frankfurter INR rate");
    return rate;
  }

  async function fetchLiveGoldData() {
    const tv = await fetchFromTradingView();

    const mcx10g = tv["MCX:GOLD1!"]?.close;
    const mcxChange = tv["MCX:GOLD1!"]?.change ?? null;
    if (typeof mcx10g !== "number") {
      throw new Error("MCX:GOLD1! price unavailable");
    }

    let xauUsd = tv["OANDA:XAUUSD"]?.close;
    let xauChange = tv["OANDA:XAUUSD"]?.change ?? null;
    let xauSource = "OANDA:XAUUSD";
    if (typeof xauUsd !== "number") {
      xauUsd = await fetchFallbackXauUsd();
      xauSource = "gold-api.com";
    }

    let usdInr = tv["FX_IDC:USDINR"]?.close;
    let fxSource = "FX_IDC:USDINR";
    if (typeof usdInr !== "number") {
      usdInr = await fetchFallbackUsdInr();
      fxSource = "frankfurter.dev";
    }

    const xauPerGram = (xauUsd * usdInr) / TROY_OZ_TO_GRAMS;
    const mcxPerGram = mcx10g / 10;
    const diffPerGram = mcxPerGram - xauPerGram;
    const diffPercent = (diffPerGram / xauPerGram) * 100;

    return {
      xauUsd,
      xauChange,
      usdInr,
      mcx10g,
      mcxChange,
      xauPerGram,
      mcxPerGram,
      diffPerGram,
      diffPercent,
      sources: { xau: xauSource, fx: fxSource, mcx: "MCX:GOLD1!" },
      updatedAt: Date.now()
    };
  }

  function convertPrices(data, purity = "24kt", weight = "1g") {
    const purityFactor = PURITY_FACTORS[purity] ?? 1;
    const weightInfo = WEIGHT_CONFIG[weight] ?? WEIGHT_CONFIG["1g"];
    const factor = purityFactor * weightInfo.grams;

    return {
      mcxPrice: data.mcxPerGram * factor,
      xauPrice: data.xauPerGram * factor,
      diffPrice: data.diffPerGram * factor,
      diffPercent: data.diffPercent,
      unitLabel: weightInfo.label
    };
  }

  function isThrottled(updatedAt, now = Date.now()) {
    if (!updatedAt) return false;
    return now - updatedAt < REFRESH_INTERVAL_MS;
  }

  root.GoldPrices = {
    TROY_OZ_TO_GRAMS,
    TULA_TO_GRAMS,
    REFRESH_INTERVAL_MS,
    fetchLiveGoldData,
    convertPrices,
    isThrottled
  };
})(globalThis);
