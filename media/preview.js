(() => {
  const nonce = document.currentScript.nonce;
  const vscode = acquireVsCodeApi();
  const byId = (id) => document.getElementById(id);
  const frame = byId("preview");
  const stage = byId("stage");
  const box = byId("frame-box");
  const status = byId("status");
  const state = {
    mode: "desktop",
    landscape: false,
    fit: true,
    width: 800,
    height: 600,
    ...vscode.getState(),
  };
  let loaded = false;
  let target;
  const feedback =
    typeof LumorcaFeedback === "function"
      ? LumorcaFeedback(frame, vscode, nonce)
      : undefined;

  for (const key of ["mode", "landscape", "fit", "width", "height"]) {
    const control = byId(key);
    if (control.type === "checkbox") control.checked = state[key];
    else control.value = state[key];
    control.addEventListener("change", () => {
      if (
        !control.checkValidity() ||
        (control.type === "number" && !control.value)
      ) {
        control.value = state[key];
        return;
      }
      state[key] =
        control.type === "checkbox"
          ? control.checked
          : control.type === "number"
            ? control.valueAsNumber
            : control.value;
      vscode.setState(state);
      layout();
    });
  }

  function layout() {
    const presets = { tablet: [768, 1024], mobile: [390, 844] };
    const desktop = state.mode === "desktop";
    byId("custom").hidden = state.mode !== "custom";
    byId("orientation").hidden = desktop;
    const size = presets[state.mode] || [state.width, state.height];
    const width = desktop
      ? stage.clientWidth
      : state.landscape
        ? Math.max(...size)
        : Math.min(...size);
    const height = desktop
      ? stage.clientHeight
      : state.landscape
        ? Math.min(...size)
        : Math.max(...size);
    const scale =
      desktop || !state.fit
        ? 1
        : Math.min(1, stage.clientWidth / width, stage.clientHeight / height);
    box.style.width = `${width * scale}px`;
    box.style.height = `${height * scale}px`;
    frame.style.width = `${width}px`;
    frame.style.height = `${height}px`;
    frame.style.transform = `scale(${scale})`;
    feedback?.layout(width, height);
    const label = `${width} × ${height} CSS px`;
    if (byId("dimensions").value !== label) byId("dimensions").value = label;
  }

  function navigate() {
    loaded = false;
    status.hidden = false;
    status.textContent = "Loading preview…";
    feedback?.navigation(target);
    frame.src = target;
  }

  frame.addEventListener("load", () => {
    if (!target) return;
    loaded = true;
    feedback?.loaded(target);
    if (status.textContent === "Loading preview…") status.hidden = true;
  });

  const send = (action) => vscode.postMessage({ action });
  byId("refresh").onclick = () => send("refresh");
  byId("external").onclick = () => send("external");
  new ResizeObserver(layout).observe(stage);
  window.addEventListener("message", (event) => {
    if (event.source === frame.contentWindow) return;
    const message = event.data;
    if (message?.kind !== "state" || message.nonce !== nonce) return;
    if (message.state === "ready") {
      const changed = target !== message.url;
      target = message.url;
      box.hidden = false;
      if (changed || message.reload) navigate();
      else if (loaded) status.hidden = true;
    } else {
      feedback?.unavailable();
      status.hidden = false;
      status.textContent = message.detail;
    }
    layout();
  });
  send("ready");
})();
