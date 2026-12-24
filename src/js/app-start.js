setupListKeywords();
initializeApp({ openStartScreen: true }).then(() => {
  initializeMobileNavigation();
  scheduleDateChangeCheck();
  startReminders();
}).catch(() => toast("Не вдалося відкрити локальне сховище")).finally(() => {
  document.documentElement.dataset.appearanceReady = "";
});

