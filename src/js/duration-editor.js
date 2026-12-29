const editorDuration = (() => {
  const panel = document.querySelector("#task-duration");
  const part = id => panel.querySelector("#duration-" + id);
  const hours = part("hours");
  const minutes = part("minutes");
  const start = part("start");
  const end = part("end");
  let base = null;
  let value = null;

  function render(next, normalizeFields = false) {
    value = next;
    const finish = scheduledEnd(els.time.value, value);
    part("label").textContent = value ? "· " + formatDuration(value) : "";
    part("times").hidden = !els.time.value;
    part("schedule").hidden = Boolean(els.time.value);
    start.value = els.time.value;
    end.value = finish?.time || "";
    part("offset").textContent = finish?.offset || "";
    // Keep both inputs as typed until blur so carried minutes aren't counted twice.
    if (normalizeFields || ![hours, minutes].includes(document.activeElement)) {
      hours.value = value ? Math.floor(value / 60) : "";
      minutes.value = value ? value % 60 : "";
    }
  }

  function setManual(next) {
    base = validDuration(next) ? next : null;
    taskTitleRecognition.overrideDuration();
    updateDesktopSaveState();
  }

  for (const preset of [15, 30, 45, 60, 120]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "meta-chip";
    button.textContent = formatDuration(preset);
    button.addEventListener("click", () => setManual(preset));
    part("presets").append(button);
  }
  for (const input of [hours, minutes]) {
    input.addEventListener("input", () => {
      if (hours.validity.valid && minutes.validity.valid) setManual(Number(hours.value) * 60 + Number(minutes.value));
    });
    input.addEventListener("blur", () => render(value, true));
  }
  part("clear").addEventListener("click", () => setManual(null));
  part("schedule").addEventListener("click", () => els.datePickerOpen.click());
  start.addEventListener("change", () => {
    taskTitleBaseDate = els.date.value;
    taskTitleBaseTime = start.value;
    els.editor.dataset.dateChosen = "true";
    taskTitleRecognition.override();
  });
  end.addEventListener("change", () => setManual(intervalMinutes(start.value, end.value, value)));
  els.input.addEventListener("titleduration", event => render(event.detail ?? base));
  return {
    get base() { return base; },
    get value() { return value; },
    reset(task) {
      panel.open = false;
      base = task?.durationMinutes ?? null;
      render(base, true);
    }
  };
})();
