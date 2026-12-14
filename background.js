if (typeof GoldPrices === "undefined" && typeof importScripts === "function") {
  importScripts("prices.js");
}

const ext = globalThis.browser ?? globalThis.chrome;
let inFlightFetch = null;

async function performFetch() {
  await ext.storage.local.set({ isRefreshing: true });
  try {
    const payload = await GoldPrices.fetchLiveGoldData();
    await ext.storage.local.set({ goldData: payload, lastError: null, isRefreshing: false });
    return { ok: true, data: payload, throttled: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await ext.storage.local.set({ lastError: message, isRefreshing: false });
    return { ok: false, error: message, throttled: false };
  }
}

async function refreshPrices() {
  if (inFlightFetch) {
    return inFlightFetch;
  }

  const { goldData } = await ext.storage.local.get(["goldData"]);
  if (GoldPrices.isThrottled(goldData?.updatedAt)) {
    return { ok: true, data: goldData, throttled: true };
  }

  inFlightFetch = performFetch().finally(() => {
    inFlightFetch = null;
  });

  return inFlightFetch;
}

function clearBadge() {
  if (ext.action?.setBadgeText) {
    ext.action.setBadgeText({ text: "" });
  }
}

ext.runtime.onInstalled.addListener(() => {
  clearBadge();
});

ext.runtime.onStartup.addListener(() => {
  clearBadge();
});

ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "REFRESH_PRICES") {
    refreshPrices().then(sendResponse);
    return true;
  }
  return false;
});
