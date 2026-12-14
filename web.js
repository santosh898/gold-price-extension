const STORAGE_KEYS = {
  data: "gold_price_data",
  purity: "gold_price_purity",
  weight: "gold_price_weight"
};

const el = {
  progressBar: document.getElementById("progressBar"),
  errorBanner: document.getElementById("errorBanner"),
  mcxValue: document.getElementById("mcxValue"),
  mcxMeta: document.getElementById("mcxMeta"),
  xauValue: document.getElementById("xauValue"),
  xauMeta: document.getElementById("xauMeta"),
  diffValue: document.getElementById("diffValue"),
  diffPct: document.getElementById("diffPct"),
  diffMeta: document.getElementById("diffMeta"),
  updatedAt: document.getElementById("updatedAt"),
  purityBtns: document.querySelectorAll("[data-purity]"),
  weightBtns: document.querySelectorAll("[data-weight]")
};

const state = {
  purity: localStorage.getItem(STORAGE_KEYS.purity) || "24kt",
  weight: localStorage.getItem(STORAGE_KEYS.weight) || "1g",
  data: loadCachedData(),
  error: null,
  inFlight: null,
  lastAutoAttemptAt: 0
};

const inrFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const intInrFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0
});

const usdFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

function loadCachedData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.data);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function saveCachedData(data) {
  try {
    localStorage.setItem(STORAGE_KEYS.data, JSON.stringify(data));
  } catch (_) {
    // Ignore storage quota errors
  }
}

function formatTime(ts) {
  if (!ts) return "Never";
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function syncToggleUI() {
  el.purityBtns.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.purity === state.purity);
  });
  el.weightBtns.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.weight === state.weight);
  });
}

function updateProgressBar() {
  const updatedAt = state.data?.updatedAt;
  if (!updatedAt) {
    el.progressBar.style.width = "0%";
    return 0;
  }
  const elapsed = Date.now() - updatedAt;
  const remaining = Math.max(0, GoldPrices.REFRESH_INTERVAL_MS - elapsed);
  const pct = (remaining / GoldPrices.REFRESH_INTERVAL_MS) * 100;
  el.progressBar.style.width = `${pct.toFixed(2)}%`;
  return remaining;
}

function render() {
  syncToggleUI();

  if (state.error) {
    el.errorBanner.textContent = `Feed error: ${state.error}`;
    el.errorBanner.classList.remove("hidden");
  } else {
    el.errorBanner.classList.add("hidden");
  }

  if (!state.data) return;

  const converted = GoldPrices.convertPrices(state.data, state.purity, state.weight);

  el.mcxValue.textContent = `₹${inrFormatter.format(converted.mcxPrice)} / ${converted.unitLabel}`;
  el.mcxMeta.textContent = `₹${intInrFormatter.format(state.data.mcx10g)} / 10g`;

  el.xauValue.textContent = `₹${inrFormatter.format(converted.xauPrice)}`;
  el.xauMeta.textContent = `$${usdFormatter.format(state.data.xauUsd)}/oz · ₹${state.data.usdInr.toFixed(2)}/$`;

  const sign = converted.diffPrice >= 0 ? "+" : "-";
  el.diffValue.textContent = `${sign}₹${inrFormatter.format(Math.abs(converted.diffPrice))}`;

  const pctSign = converted.diffPercent >= 0 ? "+" : "";
  el.diffPct.textContent = `${pctSign}${converted.diffPercent.toFixed(2)}%`;
  el.diffPct.classList.toggle("discount", converted.diffPercent < 0);
  el.diffMeta.textContent = `MCX − XAUUSD / ${converted.unitLabel}`;

  el.updatedAt.textContent = `Updated ${formatTime(state.data.updatedAt)}`;
  updateProgressBar();
}

async function refreshPrices() {
  if (document.visibilityState !== "visible") {
    return;
  }

  if (state.inFlight) {
    return state.inFlight;
  }

  if (GoldPrices.isThrottled(state.data?.updatedAt)) {
    return;
  }

  state.lastAutoAttemptAt = Date.now();
  state.inFlight = GoldPrices.fetchLiveGoldData()
    .then((payload) => {
      state.data = payload;
      state.error = null;
      saveCachedData(payload);
    })
    .catch((err) => {
      state.error = err instanceof Error ? err.message : String(err);
    })
    .finally(() => {
      state.inFlight = null;
      render();
    });

  return state.inFlight;
}

el.purityBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    state.purity = btn.dataset.purity;
    localStorage.setItem(STORAGE_KEYS.purity, state.purity);
    render();
  });
});

el.weightBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    state.weight = btn.dataset.weight;
    localStorage.setItem(STORAGE_KEYS.weight, state.weight);
    render();
  });
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    updateProgressBar();
    refreshPrices();
  }
});

setInterval(() => {
  if (document.visibilityState !== "visible") return;
  const remaining = updateProgressBar();
  if (
    remaining === 0 &&
    !state.inFlight &&
    Date.now() - state.lastAutoAttemptAt >= GoldPrices.REFRESH_INTERVAL_MS
  ) {
    refreshPrices();
  }
}, 100);

render();
if (document.visibilityState === "visible") {
  refreshPrices();
}
