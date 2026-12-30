const estimateButton = document.querySelector("#estimate-group");

async function saveGroupEstimate(plan, group, edits = [], clear = false) {
  try {
    if (!ensureCurrentDay() || plan.date !== localDateValue()) throw new Error("Date changed");
    await readwriteSnapshot([...TASK_PLACEMENT_STORES, "settings"], (data, stores) => {
      if (plan.date !== localDateValue()) throw new Error("Date changed");
      const current = data.settings.find(record => record.id === dayPlanId(plan.date));
      if (!sameDayPlan(current, plan)) throw new Error("Day plan changed");
      const records = new Map(data.tasks.map(task => [task.id, task]));
      const originals = edits.map(edit => records.get(edit.id));
      const updatedTasks = edits.map((edit, index) => {
        const task = originals[index];
        if (!task || task.status !== "active" || isTaskCompleted(task) || validDuration(task.durationMinutes)) {
          throw new Error("Task changed");
        }
        const updated = { ...task, ...edit };
        records.set(task.id, updated);
        return updated;
      });
      const updated = { ...group };
      const finish = clear ? null : groupFinishMinutes(new Date(), groupDuration(group.taskIds, records));
      if (finish === null) delete updated.finishMinutes;
      else updated.finishMinutes = finish;
      const next = { ...plan, groups: plan.groups.map(item => item.id === group.id ? updated : item) };
      writeDayPlan(stores.settings, current, next, plan.date);
      writeTaskEdits(data, stores.tasks, updatedTasks, originals);
    });
    selectedTodayGroupIds.clear();
    await refresh();
  } catch {
    await refresh();
    toast("Не вдалося зберегти розрахунок. Спробуйте ще раз.");
  }
}

function estimateSelectedGroup(clear = false) {
  const plan = todayLayout;
  if (plan?.date !== localDateValue() || selectedTodayGroupIds.size !== 1) return;
  const group = plan.groups.find(item => selectedTodayGroupIds.has(item.id));
  if (!group) return;
  const records = new Map(tasks.map(task => [task.id, task]));
  const missing = group.taskIds.map(id => records.get(id)).filter(task => task?.status === "active"
    && !isTaskCompleted(task) && !validDuration(task.durationMinutes));
  if (clear || !missing.length) return saveGroupEstimate(plan, group, [], clear);

  const dialog = document.createElement("dialog");
  dialog.className = "group-estimate";
  dialog.setAttribute("aria-labelledby", "estimate-title");
  dialog.innerHTML = `<form>
    <header><strong id="estimate-title">Не всі завдання мають тривалість</strong>
      <button type="button" aria-label="Скасувати">×</button></header>
    <p>Без тривалості — ${missing.length}. Як розрахувати час завершення?</p>
    <button type="button" class="primary">Додати тривалість</button>
    <button type="button">Врахувати лише завдання з тривалістю</button>
  </form>`;
  const form = dialog.querySelector("form");
  const [close, fill, partial] = form.querySelectorAll("button");
  dialog.onclose = () => dialog.remove();
  close.onclick = () => dialog.close();
  partial.onclick = () => {
    dialog.close();
    saveGroupEstimate(plan, group);
  };
  fill.onclick = event => {
    event.preventDefault();
    form.querySelector("strong").textContent = "Тривалість у хвилинах";
    form.querySelector("p").remove();
    partial.remove();
    const inputs = missing.map((task, index) => {
      const row = document.createElement("section");
      row.innerHTML = `<label for="estimate-${index}"></label>
        <button type="button" aria-label="Відняти 5 хвилин">−</button>
        <input id="estimate-${index}" type="number" inputmode="numeric" min="1" max="999999" required>
        <button type="button" aria-label="Додати 5 хвилин">+</button>`;
      row.querySelector("label").textContent = task.title;
      const input = row.querySelector("input");
      const [minus, plus] = row.querySelectorAll("button");
      minus.onclick = () => input.value = Math.max(1, Number(input.value) - 5);
      plus.onclick = () => input.value = Number(input.value) + 5;
      form.insertBefore(row, fill);
      return input;
    });
    fill.onclick = null;
    fill.textContent = "Зберегти й розрахувати";
    form.onsubmit = event => {
      event.preventDefault();
      const updatedAt = new Date().toISOString();
      dialog.close();
      saveGroupEstimate(plan, group, missing.map((task, i) => ({
        id: task.id, durationMinutes: inputs[i].valueAsNumber, updatedAt, lastEditedAt: updatedAt
      })));
    };
    fill.type = "submit";
  };
  document.body.append(dialog);
  dialog.showModal();
}

let estimateHoldTimer;
let estimateHeld = false;
estimateButton.onpointerdown = event => {
  if (event.button !== 0) return;
  estimateHeld = false;
  estimateButton.setPointerCapture(event.pointerId);
  estimateHoldTimer = setTimeout(() => {
    estimateHeld = true;
    estimateSelectedGroup(true);
  }, 550);
};
estimateButton.onlostpointercapture = () => clearTimeout(estimateHoldTimer);
estimateButton.oncontextmenu = event => event.preventDefault();
estimateButton.onclick = event => {
  if (!estimateHeld || !event.detail) estimateSelectedGroup(event.shiftKey);
};
