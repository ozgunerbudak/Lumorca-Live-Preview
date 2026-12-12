(() => {
  const t =
    globalThis.LumorcaText ??
    ((key, ...values) =>
      key.replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)])));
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
  let requested;
  let submittedAddress;
  let logicalSize = "";
  const address = byId("address");
  const scaleIndicator = byId("scale");
  const drawer = byId("feedback");
  const drawerSize = byId("drawer-size");
  if (drawerSize) {
    drawerSize.value = state.drawerSize ?? 32;
    drawerSize.oninput = () => {
      state.drawerSize = drawerSize.valueAsNumber;
      drawer.style.setProperty("--drawer-size", `${state.drawerSize}vh`);
      vscode.setState(state);
    };
    drawer.style.setProperty("--drawer-size", `${drawerSize.value}vh`);
  }
  if (address)
    byId("navigation").onsubmit = (event) => {
      event.preventDefault();
      const value = address.value.trim();
      if (value && value === requested) return;
      submittedAddress = value;
      vscode.postMessage({ action: "navigate", nonce, value });
    };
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
    const presets = {
      desktop: [1440, 900],
      tablet: [768, 1024],
      mobile: [390, 844],
    };
    byId("custom").hidden = state.mode !== "custom";
    byId("orientation").hidden = state.mode === "desktop";
    const [naturalWidth, naturalHeight] = presets[state.mode] || [
      state.width,
      state.height,
    ];
    const rotate = state.mode !== "desktop" && state.landscape;
    const width = rotate ? naturalHeight : naturalWidth;
    const height = rotate ? naturalWidth : naturalHeight;
    const scale = state.fit
      ? Math.min(1, stage.clientWidth / width, stage.clientHeight / height)
      : 1;
    const size = `${width}x${height}`;
    if (size !== logicalSize) {
      logicalSize = size;
      frame.style.width = `${width}px`;
      frame.style.height = `${height}px`;
    }
    box.style.width = `${width * scale}px`;
    box.style.height = `${height * scale}px`;
    frame.style.transform = `scale(${scale})`;
    feedback?.layout(width, height);
    if (scaleIndicator) scaleIndicator.value = `${Math.round(scale * 100)}%`;
    const label = t("{0} × {1} CSS px", width, height);
    if (byId("dimensions").value !== label) byId("dimensions").value = label;
  }

  function navigate() {
    loaded = false;
    status.hidden = false;
    status.textContent = t("Loading preview…");
    feedback?.navigation(target);
    frame.src = target;
  }

  frame.addEventListener("load", () => {
    if (!target) return;
    loaded = true;
    feedback?.loaded(target);
    if (status.textContent === t("Loading preview…")) status.hidden = true;
  });

  const send = (action) => vscode.postMessage({ action });
  byId("refresh").onclick = () => send("refresh");
  byId("external").onclick = () => send("external");
  let layoutPending = false;
  new ResizeObserver(() => {
    if (layoutPending) return;
    layoutPending = true;
    requestAnimationFrame(() => {
      layoutPending = false;
      layout();
    });
  }).observe(stage);
  window.addEventListener("message", (event) => {
    if (event.source === frame.contentWindow) return;
    const message = event.data;
    if (message?.kind !== "state" || message.nonce !== nonce) return;
    if (message.state === "ready") {
      const changed = target !== message.url;
      target = message.url;
      requested = target;
      if (
        address &&
        (address !== document.activeElement ||
          address.value.trim() === submittedAddress)
      )
        address.value = target;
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
