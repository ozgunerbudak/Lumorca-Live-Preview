"use strict";

const LumorcaVisualModel = (() => {
  const limit = 20;
  const instructionLimit = 1000;
  const draftLimit = 10;
  const clipboardLimit = 40000;
  const stableToken = (value) =>
    typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(value);

  function makeDraft(number) {
    return { number, title: "", next: 1, selections: [] };
  }

  function addSelection(draft, selection) {
    if (draft.selections.length >= limit) return false;
    draft.selections.push({
      ...selection,
      number: draft.next++,
      instruction: "",
      stale: false,
    });
    return true;
  }

  function stale(drafts, kind) {
    for (const draft of drafts) {
      for (const item of draft.selections) {
        if (!kind || item.kind === kind) item.stale = true;
      }
    }
  }

  function rect(x, y, width, height) {
    return { x, y, width, height };
  }

  function region(start, end, viewport) {
    const axis = (a, b, size) => {
      const low = Math.min(size - 1, Math.max(0, Math.round(Math.min(a, b))));
      const high = Math.max(
        low + 1,
        Math.min(size, Math.round(Math.max(a, b))),
      );
      return [low, high - low];
    };
    const [x, width] = axis(start.x, end.x, viewport.width);
    const [y, height] = axis(start.y, end.y, viewport.height);
    return {
      kind: "region",
      viewport: { ...viewport },
      rect: rect(x, y, width, height),
    };
  }

  function dragRegion(start, end, bounds, viewport) {
    const dx = Math.abs(end.x - start.x);
    const dy = Math.abs(end.y - start.y);
    if (!(dx > 0 && dy > 0 && viewport.width > 0 && viewport.height > 0))
      return;
    // Measure intent in displayed pixels so fitting the preview does not amplify pointer jitter.
    if (
      Math.hypot(
        (dx * bounds.width) / viewport.width,
        (dy * bounds.height) / viewport.height,
      ) < 4
    )
      return;
    return region(start, end, viewport);
  }

  function point(clientX, clientY, bounds, viewport) {
    if (!(bounds.width > 0 && bounds.height > 0)) return { x: 0, y: 0 };
    return {
      x: Math.min(
        viewport.width,
        Math.max(0, ((clientX - bounds.left) * viewport.width) / bounds.width),
      ),
      y: Math.min(
        viewport.height,
        Math.max(0, ((clientY - bounds.top) * viewport.height) / bounds.height),
      ),
    };
  }

  function fromFrame(message) {
    if (
      !message ||
      !["selected", "position"].includes(message.type) ||
      !Number.isSafeInteger(message.handle) ||
      message.handle < 1
    )
      return;
    if (message.type === "position" && message.missing === true) {
      return { handle: message.handle, missing: true };
    }
    const bounds = message.rect;
    if (
      !bounds ||
      !["x", "y", "width", "height"].every(
        (key) =>
          Number.isFinite(bounds[key]) && Math.abs(bounds[key]) <= 1000000,
      ) ||
      bounds.width <= 0 ||
      bounds.height <= 0
    )
      return;
    if (message.type === "position") {
      return {
        handle: message.handle,
        rect: rect(bounds.x, bounds.y, bounds.width, bounds.height),
      };
    }
    if (!stableToken(message.tag) || !/^[a-z][a-z0-9-]*$/.test(message.tag))
      return;
    const styles = {};
    for (const [key, re] of Object.entries({
      display: /^[a-z -]{1,30}$/,
      padding: /^(?:\d{1,5}(?:\.\d+)?px ?){1,4}$/,
      fontSize: /^\d{1,4}(?:\.\d+)?px$/,
      backgroundColor: /^rgba?\([0-9., %]{1,40}\)$/,
    })) {
      if (
        typeof message.styles?.[key] === "string" &&
        message.styles[key].length <= 60 &&
        re.test(message.styles[key])
      ) {
        styles[key] = message.styles[key];
      }
    }
    return {
      kind: "element",
      handle: message.handle,
      tag: message.tag,
      key: stableToken(message.key) ? message.key : undefined,
      route: stableToken(message.route) ? message.route : undefined,
      rect: rect(bounds.x, bounds.y, bounds.width, bounds.height),
      styles,
    };
  }

  function markdown(
    draft,
    t = (key, ...values) =>
      key.replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)])),
  ) {
    if (
      !draft.selections.length ||
      draft.selections.some((item) => !item.instruction.trim())
    )
      return;
    const literal = (value) =>
      value.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}\[\]<>|#]/g, "\\$&");
    const lines = [`# ${t("Development task")}`];
    if (draft.title.trim()) lines.push("", literal(draft.title.trim()));
    for (const item of draft.selections) {
      const { x, y, width, height } = item.rect;
      lines.push(
        "",
        `## ${t("Selection {0} · {1}", item.number, t(item.kind === "element" ? "Element" : "Region"))}`,
        "",
      );
      if (item.stale)
        lines.push(
          `- ${t("Status: stale snapshot. Confirm the target before applying changes.")}`,
        );
      lines.push(
        `- ${t("Bounds: x {0}, y {1}, width {2}, height {3} CSS px", Math.round(x), Math.round(y), Math.round(width), Math.round(height))}`,
      );
      if (item.kind === "region")
        lines.push(
          `- ${t("Reference viewport: {0} × {1} CSS px", item.viewport.width, item.viewport.height)}`,
        );
      if (item.kind === "element") {
        lines.push(`- ${t("Tag")}: \`${item.tag}\``);
        if (item.key)
          lines.push(
            `- ${t("Selector")}: \`[data-lumorca-key="${item.key}"]\``,
          );
        for (const [key, value] of Object.entries(item.styles))
          lines.push(`- ${key}: \`${value}\``);
      }
      lines.push(
        `- ${t("Route")}: ${item.route ? literal(item.route) : t("unavailable")}`,
      );
      lines.push(
        `- ${t("Source and component: unavailable")}`,
        "",
        t("Instruction:"),
        "",
      );
      lines.push(
        ...item.instruction
          .trim()
          .split(/\r?\n/)
          .map((line) => `> ${line}`),
      );
    }
    const result = lines.join("\n") + "\n";
    return result.length <= clipboardLimit ? result : undefined;
  }

  return {
    limit,
    instructionLimit,
    draftLimit,
    clipboardLimit,
    makeDraft,
    addSelection,
    stale,
    region,
    dragRegion,
    point,
    fromFrame,
    markdown,
  };
})();
