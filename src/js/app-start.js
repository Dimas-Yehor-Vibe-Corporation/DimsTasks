setupListKeywords();
initializeApp({ openStartScreen: true }).then(() => {
  initializeMobileNavigation();
  scheduleDateChangeCheck();
}).catch(() => toast("Не вдалося відкрити локальне сховище")).finally(() => {
  document.documentElement.dataset.appearanceReady = "";
});

