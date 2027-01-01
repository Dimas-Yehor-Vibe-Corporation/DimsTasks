let appServiceWorkerRegistration = null;
let lastAppUpdateCheck = 0;

function checkForAppUpdate() {
  if (!appServiceWorkerRegistration || typeof appServiceWorkerRegistration.update !== "function") return;
  if (Date.now() - lastAppUpdateCheck < 30000) return;
  lastAppUpdateCheck = Date.now();
  appServiceWorkerRegistration.update().catch(() => {});
}

async function manuallyCheckForAppUpdate() {
  if (els.checkAppUpdate.disabled) return;
  if (!("serviceWorker" in navigator)) { toast("Перевірка оновлень недоступна в цьому браузері"); return; }
  if (!document.getElementById("app-update").hidden) { toast("Оновлення готове — натисніть «Оновити»"); return; }
  els.checkAppUpdate.disabled = true;
  els.checkAppUpdate.textContent = "Перевіряю…";
  try {
    const registration = appServiceWorkerRegistration || await navigator.serviceWorker.register("./service-worker.js", { updateViaCache: "none" });
    appServiceWorkerRegistration = registration;
    let updateFound = false;
    registration.addEventListener?.("updatefound", () => { updateFound = true; }, { once: true });
    const previousController = navigator.serviceWorker.controller;
    await registration.update();
    lastAppUpdateCheck = Date.now();
    const ready = !document.getElementById("app-update").hidden || navigator.serviceWorker.controller !== previousController;
    toast(ready ? "Оновлення готове — натисніть «Оновити»" : updateFound || registration.installing || registration.waiting
      ? "Оновлення знайдено — дочекайтеся кнопки «Оновити»" : "У вас найновіша версія");
  } catch (_error) { toast("Не вдалося перевірити оновлення. Перевірте з’єднання"); }
  finally {
    els.checkAppUpdate.disabled = false;
    els.checkAppUpdate.textContent = "Перевірити оновлення";
  }
}

const releaseLabels = document.querySelectorAll(".release-label");
const settingsBuildId = document.querySelector('meta[name="dimstasks-build"]')?.content;
for (const label of releaseLabels) {
  if (label.textContent === "Версія розробки" && settingsBuildId) label.textContent += ` · ${settingsBuildId}`;
  label.addEventListener("click", animateVersionTap);
}

let versionTapAnimation;
function animateVersionTap({ currentTarget: item }) {
  if (motionReduced.matches) return;
  versionTapAnimation?.cancel();
  versionTapAnimation = item.animate(
    [{ scale: 1 }, { scale: 0.94, offset: 0.28 }, { scale: 1.04, offset: 0.66 }, { scale: 1 }],
    { duration: 320, easing: "ease-out" }
  );
}

els.checkAppUpdate.addEventListener("click", animateVersionTap);
els.checkAppUpdate.addEventListener("click", manuallyCheckForAppUpdate);

if ("serviceWorker" in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) document.getElementById("app-update").hidden = false;
    hadController = true;
  });
  document.getElementById("app-update-reload").addEventListener("click", () => window.location.reload());
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js", { updateViaCache: "none" })
      .then(registration => { appServiceWorkerRegistration = registration; })
      .catch(() => {});
  });
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) { checkForDateChange(); checkForAppUpdate(); void inspectTrash(); }
});
window.addEventListener("focus", () => { checkForDateChange(); checkForAppUpdate(); void inspectTrash(); });
systemThemeQuery.addEventListener("change", () => { if (useSystemTheme) renderAppearanceSettings(); });
