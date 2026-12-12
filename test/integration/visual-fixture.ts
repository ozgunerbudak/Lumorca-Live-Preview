/** Serialized into the integration test's Webview with its own script nonce. */
export async function visualFixture(
  bridgeExpected: boolean,
  turkish: boolean,
  report: (error?: string) => void,
) {
  const get = <T extends HTMLElement>(id: string) =>
    document.getElementById(id) as T;
  async function until(condition: () => boolean, label: string) {
    for (let i = 0; i < 100; i++) {
      if (condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(label + ": " + get("feedback-status").textContent);
  }

  try {
    const label = (en: string, tr: string) => (turkish ? tr : en);
    if (
      document.documentElement.lang !== label("en", "tr") ||
      get("refresh").textContent?.trim() !== label("⟳ Refresh", "⟳ Yenile")
    )
      throw new Error(
        "Toolbar translation did not match the selected language",
      );
    const mode = get<HTMLSelectElement>("selection-mode");
    const enable = get<HTMLButtonElement>("enable-bridge");
    await until(() => !enable.disabled, "frame load");
    const originalFrame = get<HTMLIFrameElement>("preview");
    let reloads = 0;
    originalFrame.addEventListener("load", () => reloads++);
    const originalSize = [
      originalFrame.offsetWidth,
      originalFrame.offsetHeight,
    ];
    if (originalSize.join("x") !== "1440x900")
      throw new Error("Desktop logical viewport is incorrect");
    get("feedback-toggle").click();
    const drawer = get<HTMLInputElement>("drawer-size");
    drawer.value = "62";
    drawer.dispatchEvent(new Event("input"));
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    if (
      get("preview") !== originalFrame ||
      reloads !== 0 ||
      originalFrame.offsetWidth !== 1440 ||
      originalFrame.offsetHeight !== 900
    ) {
      throw new Error("Drawer resizing changed or reloaded the iframe");
    }
    get("feedback-toggle").click();
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    if (
      get("preview") !== originalFrame ||
      reloads !== 0 ||
      originalFrame.offsetWidth !== 1440
    )
      throw new Error("Closing the drawer reloaded or resized the frame");
    get("feedback-toggle").click();
    if (mode !== document.activeElement)
      throw new Error("Feedback switch did not focus the mode selector");

    enable.click();
    if (bridgeExpected) {
      await until(() => mode.value === "element", "opt-in bridge handshake");
      const markerBefore = get("selections").childElementCount;
      const iframe = get<HTMLIFrameElement>("preview");
      if (document.activeElement !== iframe)
        throw new Error("Element mode did not focus the frame");
      // Page-window messages cannot inject metadata. Only the negotiated port is accepted.
      window.dispatchEvent(
        new MessageEvent("message", {
          source: iframe.contentWindow,
          data: {
            type: "selected",
            handle: 999,
            tag: "div",
            rect: { x: 0, y: 0, width: 60, height: 40 },
          },
        }),
      );
      if (get("selections").childElementCount !== markerBefore)
        throw new Error("Unexpected frame data accepted");
      mode.value = "region";
      mode.dispatchEvent(new Event("change"));
    } else {
      await until(
        () => mode.value === "region" && mode.options[2].disabled,
        "region fallback",
      );
    }
    for (const [key, value] of Object.entries({
      x: 3,
      y: 4,
      width: 35,
      height: 40,
    })) {
      get<HTMLInputElement>(`region-${key}`).value = String(value);
    }
    get<HTMLFormElement>("region-editor").requestSubmit();
    const instruction = get("selections").querySelector("textarea");
    if (!instruction || instruction !== document.activeElement)
      throw new Error("Region selection did not focus its instruction");
    instruction.value = "Kartı küçült 🎨";
    instruction.dispatchEvent(new Event("input"));
    const fit = get<HTMLInputElement>("fit");
    fit.checked = false;
    fit.dispatchEvent(new Event("change"));
    const surface = get("region-surface");
    const bounds = surface.getBoundingClientRect();
    if (bounds.width < 10 || bounds.height < 10)
      throw new Error("Region surface is not visible");
    // Synthetic browser events cover the handlers. Native pointer capture is on the manual checklist.
    surface.setPointerCapture = () => {};
    for (const [type, fraction] of [
      ["pointerdown", 0.1],
      ["pointermove", 0.4],
      ["pointerup", 0.4],
    ] as const) {
      surface.dispatchEvent(
        new PointerEvent(type, {
          isPrimary: true,
          pointerId: 1,
          button: 0,
          clientX:
            bounds.left +
            bounds.width * 0.1 +
            (fraction === 0.1
              ? 0
              : bounds.width / get<HTMLIFrameElement>("preview").offsetWidth),
          clientY: bounds.top + bounds.height * fraction,
        }),
      );
    }
    const items = get("selections");
    if (items.childElementCount !== 2 || get("markers").childElementCount !== 2)
      throw new Error("Dragging did not add a second numbered marker");
    const nextInstruction = items.querySelectorAll("textarea")[1];
    nextInstruction.value = "Menüyü genişlet.";
    nextInstruction.dispatchEvent(new Event("input"));
    const edit = Array.from(items.querySelectorAll("button")).find(
      (button) =>
        button.textContent === label("Edit region 2", "2. bölgeyi düzenle"),
    );
    if (!edit) throw new Error("Region edit control missing");
    edit.click();
    const x = get<HTMLInputElement>("region-x");
    x.value = "1";
    get<HTMLFormElement>("region-editor").requestSubmit();
    if (items.querySelectorAll("textarea")[1].value !== "Menüyü genişlet.")
      throw new Error("Changing region bounds lost the instruction");
    get("review-button").click();
    await until(
      () =>
        get<HTMLTextAreaElement>("review-text").value.includes(
          "Kartı küçült 🎨",
        ),
      "Unicode review",
    );
    get("copy-request").click();
    await until(
      () =>
        get("copy-status").textContent?.includes(
          label("Clipboard write failed", "Panoya yazılamadı"),
        ) === true,
      "clipboard failure feedback",
    );
    get("copy-request").click();
    await until(
      () =>
        get("copy-status").textContent?.startsWith(
          label("Copied.", "Kopyalandı."),
        ) === true,
      "explicit copy retry",
    );
    get("close-review").click();
    get("new-draft").click();
    if (get("selections").childElementCount !== 0)
      throw new Error("New request inherited previous selections");
    const requests = get<HTMLSelectElement>("draft");
    requests.value = "1";
    requests.dispatchEvent(new Event("change"));
    if (get("selections").childElementCount !== 2)
      throw new Error("Switching drafts lost the original region");
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", cancelable: true }),
    );
    if (document.activeElement !== mode)
      throw new Error("Escape did not return focus to the mode selector");
    if (String(mode.value) !== "interact")
      throw new Error("Escape did not restore interact mode");
    if (
      !get("selections").textContent?.includes(
        label("stale snapshot", "güncel değil"),
      )
    )
      throw new Error(
        "Region did not become stale after returning to interaction",
      );
    const remove = Array.from(items.querySelectorAll("button")).find(
      (button) =>
        button.textContent === label("Remove selection 1", "1. seçimi kaldır"),
    );
    remove?.click();
    if (items.querySelector("li")?.value !== 2)
      throw new Error("Removing a region renumbered the other selection");
    get("clear-selections").click();
    if (Number(items.childElementCount) !== 0)
      throw new Error("Clear selections left a draft entry");
    report();
  } catch (error) {
    report(error instanceof Error ? error.message : String(error));
  }
}
