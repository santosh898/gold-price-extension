const ext = globalThis.browser ?? globalThis.chrome;

const el = {
  progressBar: document.getElementById("progressBar"),
  errorBanner: document.getElementById("errorBanner"),
  diffPerGram: document.getElementById("diffPerGram"),
  diffPct: document.getElementById("diffPct"),
  diffMeta: document.getElementById("diffMeta"),
  xauPerGram: document.getElementById("xauPerGram"),
  xauMeta: document.getElementById("xauMeta"),
  mcxPerGram: document.getElementById("mcxPerGram"),
  mcxMeta: document.getElementById("mcxMeta"),
  updatedAt: document.getElementById("updatedAt"),
  purityBtns: document.querySelectorAll("[data-purity]"),
  weightBtns: document.querySelectorAll("[data-weight]")
};

const state = {
  purity: "24kt",
  weight: "1g",
  data: null,
  error: null,
  isRefreshing: false,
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

function setRefreshing(refreshing) {
  state.isRefreshing = Boolean(refreshing);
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

  el.mcxPerGram.textContent = `₹${inrFormatter.format(converted.mcxPrice)} / ${converted.unitLabel}`;
  el.mcxMeta.textContent = `₹${intInrFormatter.format(state.data.mcx10g)} / 10g`;

  el.xauPerGram.textContent = `₹${inrFormatter.format(converted.xauPrice)}`;
  el.xauMeta.textContent = `$${usdFormatter.format(state.data.xauUsd)}/oz · ₹${state.data.usdInr.toFixed(2)}/$`;

  const sign = converted.diffPrice >= 0 ? "+" : "-";
  el.diffPerGram.textContent = `${sign}₹${inrFormatter.format(Math.abs(converted.diffPrice))}`;

  const pctSign = converted.diffPercent >= 0 ? "+" : "";
  el.diffPct.textContent = `${pctSign}${converted.diffPercent.toFixed(2)}%`;
  el.diffPct.classList.toggle("discount", converted.diffPercent < 0);
  el.diffMeta.textContent = `MCX − XAUUSD / ${converted.unitLabel}`;

  el.updatedAt.textContent = `Updated ${formatTime(state.data.updatedAt)}`;
  updateProgressBar();
}

async function triggerRefresh() {
  state.lastAutoAttemptAt = Date.now();
  setRefreshing(true);
  try {
    const res = await ext.runtime.sendMessage({ type: "REFRESH_PRICES" });
    if (res?.throttled) {
      state.lastAutoAttemptAt = 0;
    }
    if (res?.ok) {
      state.data = res.data;
      state.error = null;
    } else {
      const stored = await ext.storage.local.get(["goldData", "lastError"]);
      state.data = stored.goldData || state.data;
      state.error = res?.error || stored.lastError || "Unable to refresh";
    }
    render();
  } catch (err) {
    const stored = await ext.storage.local.get(["goldData", "lastError"]);
    state.data = stored.goldData || state.data;
    state.error = err?.message || "Extension background error";
    render();
  } finally {
    const { isRefreshing } = await ext.storage.local.get(["isRefreshing"]);
    setRefreshing(isRefreshing);
  }
}

el.purityBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    state.purity = btn.dataset.purity;
    ext.storage.local.set({ purity: state.purity });
    render();
  });
});

el.weightBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    state.weight = btn.dataset.weight;
    ext.storage.local.set({ weight: state.weight });
    render();
  });
});

ext.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.isRefreshing) {
    setRefreshing(changes.isRefreshing.newValue);
  }
  if (changes.goldData || changes.lastError) {
    ext.storage.local.get(["goldData", "lastError"]).then((stored) => {
      state.data = stored.goldData || state.data;
      state.error = stored.lastError || null;
      render();
    });
  }
});

async function init() {
  const stored = await ext.storage.local.get([
    "goldData",
    "lastError",
    "isRefreshing",
    "purity",
    "weight"
  ]);
  if (stored.purity) state.purity = stored.purity;
  if (stored.weight) state.weight = stored.weight;
  if (stored.goldData) state.data = stored.goldData;
  state.error = stored.lastError || null;

  setRefreshing(stored.isRefreshing);
  render();

  setInterval(() => {
    const remaining = updateProgressBar();
    if (
      remaining === 0 &&
      !state.isRefreshing &&
      Date.now() - state.lastAutoAttemptAt >= GoldPrices.REFRESH_INTERVAL_MS
    ) {
      triggerRefresh();
    }
  }, 100);
  await triggerRefresh();
}

init();
