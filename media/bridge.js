/* Lumorca Visual Selection bridge. Use only in a development preview. */
(() => {
  "use strict";
  const peers = /^vscode-webview:\/\/[a-z0-9-]+$/i;
  const token = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
  const excluded =
    'input,textarea,select,option,[contenteditable],[hidden],[inert],[aria-hidden="true"],[data-lumorca-private],script,style,template,iframe,canvas,video';
  let channel;
  let watching;
  let active = false;
  let turkish = false;
  let due;
  let routePoll;
  let lastRoute;
  let hover;
  let keyboardTarget;
  let announcement;
  let nextHandle = 1;
  const tracked = new Map();

  function routeStamp() {
    return location.pathname + location.search + location.hash;
  }

  function eligible(element) {
    return (
      element instanceof Element &&
      element.isConnected &&
      !element.closest(excluded) &&
      element.getClientRects().length > 0 &&
      (element.checkVisibility?.({
        opacityProperty: true,
        visibilityProperty: true,
      }) ??
        true) &&
      getComputedStyle(element).visibility === "visible"
    );
  }

  function bounds(element) {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  }

  function draw(element) {
    hover?.remove();
    hover = undefined;
    if (!element) return;
    const { x, y, width, height } = bounds(element);
    hover = document.createElement("div");
    hover.setAttribute("aria-hidden", "true");
    Object.assign(hover.style, {
      position: "fixed",
      pointerEvents: "none",
      zIndex: "2147483647",
      outline: "2px solid #04b6df",
      background: "rgba(4, 182, 223, .12)",
      left: `${x}px`,
      top: `${y}px`,
      width: `${width}px`,
      height: `${height}px`,
    });
    document.documentElement.append(hover);
  }

  function clearTarget() {
    keyboardTarget = undefined;
    announcement?.remove();
    announcement = undefined;
    draw(undefined);
  }

  function announce(text) {
    if (!announcement) {
      announcement = document.createElement("div");
      announcement.setAttribute("role", "status");
      announcement.setAttribute("data-lumorca-private", "");
      Object.assign(announcement.style, {
        position: "fixed",
        width: "1px",
        height: "1px",
        clipPath: "inset(50%)",
        overflow: "hidden",
        whiteSpace: "nowrap",
      });
      document.documentElement.append(announcement);
      const current = announcement;
      // Give assistive technology a chance to register the live region.
      setTimeout(() => {
        if (announcement === current && !current.textContent)
          current.textContent = text;
      }, 0);
      return;
    }
    announcement.textContent = text;
  }

  function navigateTarget(backward, focused) {
    const candidates = Array.from(document.querySelectorAll("body *")).filter(
      (element) => {
        if (!eligible(element)) return false;
        const { width, height } = bounds(element);
        return width > 0 && height > 0;
      },
    );
    if (!candidates.length) {
      clearTarget();
      announce(
        turkish
          ? "Bu sayfada seçilebilecek öğe yok."
          : "No selectable elements on this page.",
      );
      return;
    }
    const index = candidates.indexOf(keyboardTarget ?? focused);
    const next =
      index === -1
        ? backward
          ? candidates.length - 1
          : 0
        : (index + (backward ? -1 : 1) + candidates.length) % candidates.length;
    keyboardTarget = candidates[next];
    keyboardTarget.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: "instant",
    });
    draw(keyboardTarget);
    announce(
      turkish
        ? `Hedef ${next + 1} / ${candidates.length}, ${keyboardTarget.localName}. Seçmek için Enter veya Boşluk, çıkmak için Escape.`
        : `Target ${next + 1} of ${candidates.length}, ${keyboardTarget.localName}. Enter or Space to select. Escape to exit.`,
    );
  }

  function unique(key) {
    const nodes = document.querySelectorAll(`[data-lumorca-key="${key}"]`);
    return nodes.length === 1 ? nodes[0] : undefined;
  }

  function update() {
    due = undefined;
    for (const [handle, record] of tracked) {
      let element = record.element;
      if (record.route !== routeStamp()) record.invalid = true;
      if (!record.invalid && record.key) {
        const matches = document.querySelectorAll(
          `[data-lumorca-key="${record.key}"]`,
        );
        if (matches.length > 1) record.invalid = true;
        element = matches.length === 1 ? matches[0] : undefined;
      }
      if (
        record.invalid ||
        !eligible(element) ||
        element.localName !== record.tag
      ) {
        channel?.postMessage({ type: "position", handle, missing: true });
        continue;
      }
      record.element = element;
      channel?.postMessage({ type: "position", handle, rect: bounds(element) });
    }
  }

  function schedule() {
    if (tracked.size && due === undefined) due = setTimeout(update, 80);
  }

  function pick(element) {
    if (
      !eligible(element) ||
      tracked.size >= 200 ||
      typeof element.localName !== "string"
    )
      return;
    const handle = nextHandle++;
    const candidate = element.getAttribute("data-lumorca-key") ?? "";
    const key =
      token.test(candidate) && unique(candidate) === element
        ? candidate
        : undefined;
    const label =
      document.documentElement.getAttribute("data-lumorca-route") ?? "";
    const route = token.test(label) ? label : undefined;
    const { display, padding, fontSize, backgroundColor } =
      getComputedStyle(element);
    tracked.set(handle, {
      element,
      tag: element.localName,
      key,
      route: routeStamp(),
    });
    channel?.postMessage({
      type: "selected",
      handle,
      tag: element.localName,
      key,
      route,
      styles: { display, padding, fontSize, backgroundColor },
      rect: bounds(element),
    });
  }

  function eventHandler(event) {
    if (!active || !event.isTrusted) return;
    const element = event.target;
    event.stopImmediatePropagation();
    if (event.cancelable) event.preventDefault();
    if (event.type === "pointermove") {
      keyboardTarget = undefined;
      draw(eligible(element) ? element : undefined);
    }
    if (event.type === "pointerout" && !keyboardTarget) draw(undefined);
    if (event.type === "click") {
      clearTarget();
      pick(element);
    }
    if (event.type === "keydown") {
      if (event.key === "Escape") {
        active = false;
        clearTarget();
        channel?.postMessage({ type: "exit" });
      } else if (["Tab", "ArrowDown", "ArrowUp"].includes(event.key)) {
        navigateTarget(
          event.key === "ArrowUp" || (event.key === "Tab" && event.shiftKey),
          element,
        );
      } else if (
        (event.key === "Enter" || event.key === " ") &&
        !event.repeat
      ) {
        if (keyboardTarget && !eligible(keyboardTarget)) {
          navigateTarget(false, element);
          return;
        }
        pick(keyboardTarget ?? element);
      }
    }
  }

  function close() {
    active = false;
    clearTarget();
    tracked.clear();
    if (due !== undefined) clearTimeout(due);
    due = undefined;
    clearInterval(routePoll);
    watching?.disconnect();
    watching = undefined;
    channel?.close();
    channel = undefined;
  }

  window.addEventListener("message", (event) => {
    if (
      window.parent === window ||
      event.source !== window.parent ||
      !peers.test(event.origin) ||
      event.data?.type !== "lumorca:connect" ||
      event.data?.version !== 1 ||
      event.ports.length !== 1
    )
      return;
    close();
    channel = event.ports[0];
    channel.onmessage = ({ data }) => {
      if (data?.type === "mode") {
        active = data.active === true;
        turkish = data.language === "tr";
        if (!active) clearTarget();
      } else if (data?.type === "forget" && Number.isSafeInteger(data.handle)) {
        tracked.delete(data.handle);
      } else if (data?.type === "measure") {
        schedule();
      } else if (data?.type === "close") {
        close();
      }
    };
    watching = new MutationObserver(schedule);
    watching.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });
    lastRoute = routeStamp();
    routePoll = setInterval(() => {
      const current = routeStamp();
      if (lastRoute !== current) {
        lastRoute = current;
        schedule();
      }
    }, 250);
    channel.postMessage({ type: "ready", version: 1 });
  });

  for (const event of [
    "pointermove",
    "pointerout",
    "pointerdown",
    "pointerup",
    "mousedown",
    "mouseup",
    "touchstart",
    "touchend",
    "click",
    "auxclick",
    "dblclick",
    "contextmenu",
    "keydown",
    "keyup",
    "submit",
    "dragstart",
    "dragover",
    "drop",
  ]) {
    window.addEventListener(event, eventHandler, {
      capture: true,
      passive: false,
    });
  }
  for (const event of ["resize", "scroll", "popstate", "hashchange"]) {
    window.addEventListener(
      event,
      () => {
        if (active && keyboardTarget)
          draw(eligible(keyboardTarget) ? keyboardTarget : undefined);
        schedule();
      },
      { capture: true, passive: true },
    );
  }
  window.addEventListener("pagehide", close);
})();
