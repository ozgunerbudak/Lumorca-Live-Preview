"use strict";

function LumorcaFeedback(frame, vscode, nonce) {
  const t =
    globalThis.LumorcaText ??
    ((key, ...values) =>
      key.replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)])));
  const model = LumorcaVisualModel;
  const byId = (id) => document.getElementById(id);
  const panel = byId("feedback");
  const toggle = byId("feedback-toggle");
  const select = byId("selection-mode");
  const surface = byId("region-surface");
  const markers = byId("markers");
  const list = byId("selections");
  const form = byId("region-editor");
  const review = byId("review");
  const copy = byId("copy-request");
  const output = byId("review-text");
  const status = byId("feedback-status");
  const bridgeButton = byId("enable-bridge");
  const fields = ["x", "y", "width", "height"];
  const drafts = [model.makeDraft(1)];
  let draft = drafts[0];
  let nextDraft = 2;
  let viewport = { width: 0, height: 0 };
  let mode = "interact";
  let start;
  let pending;
  let pointer;
  let editing;
  let url;
  let port;
  let generation = 0;
  let ready = false;
  let frameReady = false;
  let handshake;
  let exported;
  let copyId = 0;
  let waitingForCopy;

  function button(text, click) {
    const target = document.createElement("button");
    target.type = "button";
    target.textContent = text;
    target.onclick = click;
    return target;
  }

  function redraw() {
    const bounds = markers.getBoundingClientRect();
    const scaleX = bounds.width / viewport.width;
    const scaleY = bounds.height / viewport.height;
    markers.replaceChildren();
    if (!(scaleX > 0 && scaleY > 0)) return;
    for (const item of [...draft.selections, ...(pending ? [pending] : [])]) {
      if (item.kind === "element" && item.stale) continue;
      const badge = document.createElement("div");
      badge.className = "selection-marker";
      if (item.stale) badge.classList.add("stale");
      if (item === pending) badge.classList.add("pending");
      const { x, y, width, height } = item.rect;
      if (
        x + width <= 0 ||
        y + height <= 0 ||
        x >= viewport.width ||
        y >= viewport.height
      )
        continue;
      const left = Math.max(0, x);
      const top = Math.max(0, y);
      Object.assign(badge.style, {
        left: `${left * scaleX}px`,
        top: `${top * scaleY}px`,
        width: `${(Math.min(viewport.width, x + width) - left) * scaleX}px`,
        height: `${(Math.min(viewport.height, y + height) - top) * scaleY}px`,
      });
      if (item.number !== undefined) {
        const number = document.createElement("span");
        number.textContent = String(item.number);
        badge.append(number);
      }
      markers.append(badge);
    }
  }

  function closeReview(focus = false) {
    if (review.hidden) return;
    exported = undefined;
    waitingForCopy = undefined;
    review.hidden = true;
    output.value = "";
    if (focus) byId("review-button").focus();
  }

  function renderList(focusNumber) {
    list.replaceChildren();
    for (const item of draft.selections) {
      const row = document.createElement("li");
      row.value = item.number;
      const name = document.createElement("strong");
      name.textContent =
        item.kind === "element"
          ? t("Element · {0}", item.key ?? item.tag)
          : t("Region");
      const state = document.createElement("span");
      state.dataset.selection = String(item.number);
      state.textContent = item.stale ? t(" (stale snapshot)") : "";
      const label = document.createElement("label");
      label.textContent = t("Instruction for selection {0}", item.number);
      const input = document.createElement("textarea");
      input.rows = 2;
      input.maxLength = model.instructionLimit;
      input.value = item.instruction;
      input.addEventListener("input", () => {
        item.instruction = input.value;
        closeReview();
      });
      label.append(input);
      row.append(name, state, label);
      if (item.kind === "region")
        row.append(
          button(t("Edit region {0}", item.number), () => editRegion(item)),
        );
      row.append(
        button(t("Remove selection {0}", item.number), () => {
          forget(item);
          draft.selections = draft.selections.filter(
            (selection) => selection !== item,
          );
          if (editing === item) resetRegion();
          renderList();
          select.focus();
        }),
      );
      list.append(row);
      if (focusNumber === item.number) input.focus();
    }
    byId("clear-selections").disabled = !draft.selections.length;
    byId("review-button").disabled = !draft.selections.length;
    closeReview();
    redraw();
  }

  function updateStale() {
    for (const label of list.querySelectorAll("[data-selection]")) {
      const item = draft.selections.find(
        (entry) => String(entry.number) === label.dataset.selection,
      );
      const value = item?.stale ? t(" (stale snapshot)") : "";
      if (label.textContent !== value) label.textContent = value;
    }
    redraw();
  }

  function markStale(kind) {
    const hadFresh = drafts.some((entry) =>
      entry.selections.some(
        (item) => !item.stale && (!kind || item.kind === kind),
      ),
    );
    model.stale(drafts, kind);
    if (hadFresh) closeReview();
    updateStale();
  }

  function emit(data) {
    port?.postMessage(data);
  }

  function forget(item) {
    if (item.kind === "element" && item.generation === generation)
      emit({ type: "forget", handle: item.handle });
  }

  function resetRegion(rect) {
    editing = undefined;
    const values = rect ?? {
      x: 0,
      y: 0,
      width: Math.max(1, Math.round(viewport.width / 2)),
      height: Math.max(1, Math.round(viewport.height / 2)),
    };
    for (const key of fields) byId(`region-${key}`).value = values[key];
    byId("save-region").textContent = t("Add region");
    byId("cancel-region").hidden = true;
  }

  function changeMode(next, description) {
    if (!frameReady && next !== "interact") next = "interact";
    if (next === "element" && !ready) next = "region";
    if (mode === "region" && next !== "region") markStale("region");
    mode = next;
    select.value = mode;
    surface.hidden = mode !== "region";
    form.hidden = mode !== "region";
    start = pending = pointer = undefined;
    if (mode === "region") resetRegion();
    emit({
      type: "mode",
      active: mode === "element",
      language: globalThis.LumorcaLocale?.language,
    });
    if (mode === "element") frame.focus();
    status.textContent =
      description ??
      {
        interact: t("Interact with the application."),
        region: t("Drag on the preview or enter region coordinates."),
        element: t(
          "Hover and click, or use Tab and Shift+Tab to move between elements. Press Enter or Space to select and Escape to exit.",
        ),
      }[mode];
    redraw();
  }

  function editRegion(item) {
    if (!frameReady) return;
    changeMode("region");
    editing = item;
    for (const key of fields) byId(`region-${key}`).value = item.rect[key];
    byId("save-region").textContent = t("Update region {0}", item.number);
    byId("cancel-region").hidden = false;
    byId("region-x").focus();
  }

  function add(selection, focus = true) {
    if (!model.addSelection(draft, selection)) {
      status.textContent = t(
        "A request supports up to {0} selections.",
        model.limit,
      );
      return false;
    }
    renderList(focus ? draft.next - 1 : undefined);
    return true;
  }

  surface.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || pointer !== undefined) return;
    pointer = event.pointerId;
    surface.setPointerCapture(pointer);
    start = model.point(
      event.clientX,
      event.clientY,
      surface.getBoundingClientRect(),
      viewport,
    );
    pending = undefined;
    redraw();
  });
  surface.addEventListener("pointermove", (event) => {
    if (!start || event.pointerId !== pointer) return;
    const bounds = surface.getBoundingClientRect();
    const end = model.point(event.clientX, event.clientY, bounds, viewport);
    pending = model.dragRegion(start, end, bounds, viewport);
    redraw();
  });
  surface.addEventListener("pointerup", (event) => {
    if (!start || event.pointerId !== pointer) return;
    const bounds = surface.getBoundingClientRect();
    const end = model.point(event.clientX, event.clientY, bounds, viewport);
    const selection = model.dragRegion(start, end, bounds, viewport);
    start = pending = pointer = undefined;
    if (selection) add(selection);
    redraw();
  });
  for (const event of ["pointercancel", "lostpointercapture"]) {
    surface.addEventListener(event, () => {
      start = pending = pointer = undefined;
      redraw();
    });
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    if (mode !== "region" || !frameReady) return;
    const [x, y, width, height] = fields.map(
      (key) => byId(`region-${key}`).valueAsNumber,
    );
    if (
      ![x, y, width, height].every(Number.isInteger) ||
      x < 0 ||
      y < 0 ||
      width < 1 ||
      height < 1 ||
      x + width > viewport.width ||
      y + height > viewport.height
    ) {
      status.textContent = t("Enter a region within the current viewport.");
      return;
    }
    const selection = model.region(
      { x, y },
      { x: x + width, y: y + height },
      viewport,
    );
    if (editing) {
      const number = editing.number;
      Object.assign(editing, selection, { stale: false });
      resetRegion(selection.rect);
      renderList(number);
    } else {
      add(selection);
    }
  };
  byId("cancel-region").onclick = () => resetRegion();

  function closeBridge() {
    clearTimeout(handshake);
    emit({ type: "close" });
    port?.close();
    port = undefined;
    generation += 1;
    ready = false;
    select.options[2].disabled = true;
    bridgeButton.disabled = !frameReady;
    if (mode === "element")
      changeMode(
        "region",
        t("Page disconnected. Region selection is available."),
      );
    markStale("element");
  }

  function connect() {
    if (!frameReady || !url || !frame.contentWindow) return;
    closeBridge();
    const channel = new MessageChannel();
    port = channel.port1;
    const current = generation;
    bridgeButton.disabled = true;
    status.textContent = t("Looking for the app’s opt-in bridge…");
    port.onmessage = ({ data }) => {
      if (current !== generation) return;
      if (data?.type === "ready" && data.version === 1 && !ready) {
        clearTimeout(handshake);
        ready = true;
        select.options[2].disabled = false;
        changeMode("element");
      } else if (ready && data?.type === "exit" && mode === "element") {
        changeMode("interact");
        select.focus();
      } else if (ready) {
        const item = model.fromFrame(data);
        if (!item) return;
        if (data.type === "selected") {
          const duplicate = drafts.some((entry) =>
            entry.selections.some(
              (selection) =>
                selection.handle === item.handle &&
                selection.generation === current,
            ),
          );
          if (duplicate) return;
          if (
            mode !== "element" ||
            !add({ ...item, generation: current }, false)
          )
            emit({ type: "forget", handle: item.handle });
        } else {
          for (const entry of drafts) {
            const selection = entry.selections.find(
              (value) =>
                value.handle === item.handle && value.generation === current,
            );
            if (!selection) continue;
            const changed =
              selection.stale !== !!item.missing ||
              (item.rect &&
                Object.keys(item.rect).some(
                  (key) =>
                    Math.round(item.rect[key]) !==
                    Math.round(selection.rect[key]),
                ));
            selection.stale = !!item.missing;
            if (item.rect) selection.rect = item.rect;
            if (changed && entry === draft) closeReview();
          }
          updateStale();
        }
      }
    };
    try {
      frame.contentWindow.postMessage(
        { type: "lumorca:connect", version: 1 },
        new URL(url).origin,
        [channel.port2],
      );
    } catch {
      channel.port2.close();
      closeBridge();
      changeMode(
        "region",
        t("The bridge could not connect. Region selection is available."),
      );
      return;
    }
    handshake = setTimeout(() => {
      closeBridge();
      changeMode(
        "region",
        t("No compatible bridge responded. Region selection is available."),
      );
    }, 1400);
  }

  bridgeButton.onclick = () => {
    if (!frameReady || !url) return;
    connect();
  };
  select.onchange = () => changeMode(select.value);
  toggle.onclick = () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
    if (panel.hidden) changeMode("interact");
    else select.focus();
  };
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && mode !== "interact") {
      event.preventDefault();
      changeMode("interact");
      select.focus();
    }
  });

  function renderDrafts() {
    const selector = byId("draft");
    selector.replaceChildren();
    for (const entry of drafts) {
      const option = document.createElement("option");
      option.value = entry.number;
      option.textContent = entry.title.trim()
        ? `${entry.number}. ${entry.title.trim()}`
        : t("Request {0}", entry.number);
      selector.append(option);
    }
    selector.value = draft.number;
    byId("draft-title").value = draft.title;
    byId("new-draft").disabled = drafts.length >= model.draftLimit;
    resetRegion();
    renderList();
  }

  byId("draft").onchange = (event) => {
    draft =
      drafts.find((entry) => entry.number === Number(event.target.value)) ??
      draft;
    renderDrafts();
  };
  byId("draft-title").oninput = (event) => {
    draft.title = event.target.value;
    byId("draft").selectedOptions[0].textContent = draft.title.trim()
      ? `${draft.number}. ${draft.title.trim()}`
      : t("Request {0}", draft.number);
    closeReview();
  };
  byId("new-draft").onclick = () => {
    if (drafts.length >= model.draftLimit) return;
    draft = model.makeDraft(nextDraft++);
    drafts.push(draft);
    renderDrafts();
    byId("draft-title").focus();
  };
  byId("delete-draft").onclick = () => {
    for (const item of draft.selections) forget(item);
    drafts.splice(drafts.indexOf(draft), 1);
    if (!drafts.length) drafts.push(model.makeDraft(nextDraft++));
    draft = drafts[0];
    renderDrafts();
    byId("draft").focus();
  };
  byId("clear-selections").onclick = () => {
    for (const item of draft.selections) forget(item);
    draft.selections = [];
    resetRegion();
    renderList();
    select.focus();
  };
  byId("review-button").onclick = () => {
    exported = model.markdown(draft, t);
    if (!exported) {
      status.textContent = t(
        "Enter an instruction for every selection before reviewing.",
      );
      return;
    }
    output.value = exported;
    byId("copy-status").textContent = "";
    review.hidden = false;
    copy.disabled = false;
    output.focus();
  };
  byId("close-review").onclick = () => closeReview(true);
  copy.onclick = () => {
    if (!exported || review.hidden || waitingForCopy !== undefined) return;
    waitingForCopy = ++copyId;
    copy.disabled = true;
    byId("copy-status").textContent = t("Copying…");
    vscode.postMessage({
      action: "copyVisualRequest",
      nonce,
      requestId: waitingForCopy,
      markdown: exported,
    });
  };
  window.addEventListener("message", ({ data, source }) => {
    if (
      source === frame.contentWindow ||
      data?.kind !== "visual-copy" ||
      data.nonce !== nonce ||
      waitingForCopy === undefined ||
      waitingForCopy !== data.requestId
    )
      return;
    waitingForCopy = undefined;
    copy.disabled = false;
    byId("copy-status").textContent =
      data.ok === true
        ? t("Copied. Paste the request into your coding agent.")
        : t("Clipboard write failed. Retry or copy the text manually.");
  });
  window.addEventListener("pagehide", closeBridge);

  renderDrafts();
  return {
    layout(width, height) {
      if (width !== viewport.width || height !== viewport.height) {
        viewport = { width, height };
        markStale("region");
        if (!editing) resetRegion();
        emit({ type: "measure" });
      }
      redraw();
    },
    navigation(target) {
      url = target;
      frameReady = false;
      changeMode("interact");
      closeBridge();
      markStale();
      select.disabled = true;
    },
    loaded(target) {
      closeBridge();
      markStale();
      url = target;
      frameReady = true;
      select.disabled = false;
      bridgeButton.disabled = false;
      status.textContent = t(
        "Select a region or enable the app’s opt-in bridge.",
      );
      // Approval covers this preview origin, but a reload never resumes selection mode.
    },
    unavailable() {
      frameReady = false;
      changeMode("interact");
      closeBridge();
      markStale();
      select.disabled = true;
    },
  };
}
