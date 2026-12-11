import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { copyVisualRequest, visualCopy } from "../src/visual-clipboard";

type Region = {
  kind: "region";
  rect: { x: number; y: number; width: number; height: number };
  viewport: { width: number; height: number };
};
type Draft = {
  title: string;
  selections: (Region & {
    number: number;
    instruction: string;
    stale: boolean;
  })[];
};
type Model = {
  makeDraft(number: number): Draft;
  addSelection(draft: Draft, selection: Region): boolean;
  region(
    start: { x: number; y: number },
    end: { x: number; y: number },
    viewport: Region["viewport"],
  ): Region;
  point(
    x: number,
    y: number,
    bounds: { left: number; top: number; width: number; height: number },
    viewport: Region["viewport"],
  ): { x: number; y: number };
  dragRegion(
    start: { x: number; y: number },
    end: { x: number; y: number },
    bounds: { width: number; height: number },
    viewport: Region["viewport"],
  ): Region | undefined;
  stale(drafts: Draft[], kind?: string): void;
  markdown(draft: Draft): string | undefined;
  fromFrame(input: unknown): unknown;
};

const model = async (): Promise<Model> =>
  runInNewContext(
    (await readFile("media/visual-model.js", "utf8")) + "\nLumorcaVisualModel",
  );

test("regions invert Fit scaling, clamp to the viewport and use whole CSS pixels", async () => {
  const { point, region } = await model();
  const viewport = { width: 390, height: 844 };
  const surface = { left: 20, top: 30, width: 195, height: 422 };
  const a = point(215.5, 452.5, surface, viewport);
  const b = point(25.25, 40.25, surface, viewport);
  assert.equal(
    JSON.stringify(region(a, b, viewport).rect),
    '{"x":11,"y":21,"width":379,"height":823}',
  );
  assert.equal(point(-1, -2, surface, viewport).x, 0);
});

test("drafts retain independent instructions, stable numbering, stale context and Unicode", async () => {
  const { addSelection, makeDraft, markdown, region, stale } = await model();
  const first = makeDraft(1);
  const second = makeDraft(2);
  const box = region(
    { x: 3, y: 5 },
    { x: 21, y: 27 },
    { width: 390, height: 844 },
  );
  assert(addSelection(first, box));
  assert(addSelection(first, box));
  assert(addSelection(second, box));
  first.selections.shift();
  assert(addSelection(first, box));
  first.selections[0].instruction =
    "Kartı küçült.\nArka planı koyu mavi yap. 🟦";
  assert.equal(markdown(first), undefined);
  first.selections[1].instruction = "Menüyü genişlet.";
  first.title = "Görsel düzenleme";
  stale([first], "region");
  const output = markdown(first);
  assert(output);
  assert.match(output, /Selection 2/);
  assert.match(output, /Selection 3/);
  assert.match(output, /> Arka planı koyu mavi yap. 🟦/);
  assert.match(output, /stale snapshot/);
  assert.equal(second.selections[0].instruction, "");
  assert.equal(second.selections[0].stale, false);
});

test("frame metadata validation accepts an allowlist and drops sensitive or malformed fields", async () => {
  const { fromFrame } = await model();
  const record = {
    type: "selected",
    handle: 1,
    tag: "button",
    key: "revenue",
    route: "home?secret=Canary",
    text: "Canary",
    id: "Canary",
    source: "Canary",
    rect: { x: 5, y: 6, width: 20, height: 25 },
    styles: {
      display: "inline-block",
      fontSize: "14px",
      backgroundColor: "url(https://secret)",
      arbitrary: "Canary",
    },
  };
  const validated = JSON.stringify(fromFrame(record));
  assert.match(validated, /revenue/);
  assert.match(validated, /14px/);
  assert.doesNotMatch(validated, /Canary|secret|arbitrary|route/);
  assert.equal(fromFrame({ ...record, handle: -5 }), undefined);
  assert.equal(
    fromFrame({ ...record, rect: { ...record.rect, x: Infinity } }),
    undefined,
  );
  assert.equal(fromFrame({ ...record, type: "copyVisualRequest" }), undefined);
});

test("only bounded nonce-authenticated clipboard messages can be exported and failures are reported", async () => {
  const markdown = "# Development task\n\n> Rengi değiştir 🎨\n";
  const message = {
    action: "copyVisualRequest",
    nonce: "valid",
    requestId: 1,
    markdown,
  };
  assert.equal(visualCopy({ ...message, nonce: "forged" }, "valid"), undefined);
  assert.equal(visualCopy({ ...message, requestId: 1.5 }, "valid"), undefined);
  assert.equal(
    visualCopy({ ...message, markdown: markdown + "x".repeat(40000) }, "valid"),
    undefined,
  );
  assert.equal(visualCopy(message, "valid")?.markdown, markdown);
  const writes: string[] = [];
  assert(
    await copyVisualRequest(async (value) => {
      writes.push(value);
    }, markdown),
  );
  assert.deepEqual(writes, [markdown]);
  assert.equal(
    await copyVisualRequest(async () => {
      throw new Error("busy");
    }, markdown),
    false,
  );
});

test("bridge rejects foreign parents, gates gestures, rebinds compatible DOM replacements and disposes", async () => {
  const handlers = new Map<string, (event: Record<string, unknown>) => void>();
  const messages: Record<string, unknown>[] = [];
  const parent = {};
  const location = { pathname: "/route", search: "?token=secret", hash: "" };
  let closed = false;
  let disconnected = false;
  let listeners = true;
  const eventPort = {
    postMessage: (value: Record<string, unknown>) => messages.push(value),
    close: () => {
      closed = true;
    },
    onmessage: (event: { data: unknown }) => {
      void event;
    },
  };
  class AppElement {
    isConnected = true;
    localName = "button";
    private = false;
    y = 10;
    closest = () => (this.private ? this : undefined);
    getClientRects = () => [this.getBoundingClientRect()];
    getBoundingClientRect = () => ({ x: 5, y: this.y, width: 120, height: 30 });
    getAttribute = () => "card";
  }
  const initial = new AppElement();
  let nodes = [initial];
  runInNewContext(await readFile("media/bridge.js", "utf8"), {
    window: {
      parent,
      addEventListener: (
        name: string,
        cb: typeof handlers extends Map<string, infer Fn> ? Fn : never,
      ) => handlers.set(name, cb),
    },
    document: {
      documentElement: { getAttribute: () => "dashboard" },
      querySelectorAll: () => nodes,
    },
    Element: AppElement,
    location,
    getComputedStyle: () => ({
      display: "block",
      visibility: "visible",
      fontSize: "16px",
    }),
    MutationObserver: class {
      observe() {}
      disconnect() {
        disconnected = true;
      }
    },
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {
      listeners = false;
    },
  });
  const handshake = {
    source: parent,
    data: { type: "lumorca:connect", version: 1 },
    ports: [eventPort],
  };
  handlers.get("message")?.({ ...handshake, origin: "http://127.0.0.1:3000" });
  handlers.get("message")?.({
    ...handshake,
    source: {},
    origin: "vscode-webview://host",
  });
  assert.equal(messages.length, 0);
  handlers.get("message")?.({ ...handshake, origin: "vscode-webview://host" });
  assert.equal(messages.shift()?.type, "ready");
  const click = (target: AppElement, isTrusted = true) => {
    let intercepted = false;
    handlers.get("click")?.({
      type: "click",
      target,
      isTrusted,
      cancelable: true,
      stopImmediatePropagation() {},
      preventDefault() {
        intercepted = true;
      },
    });
    return intercepted;
  };
  assert.equal(click(initial), false);
  eventPort.onmessage({ data: { type: "mode", active: true } });
  assert.equal(click(initial, false), false);
  initial.private = true;
  assert.equal(click(initial), true);
  assert.equal(messages.length, 0);
  initial.private = false;
  assert.equal(click(initial), true);
  const selected = messages.shift();
  assert.equal(selected?.type, "selected");
  assert.equal(selected?.key, "card");
  assert.equal(selected?.route, "dashboard");
  assert.doesNotMatch(JSON.stringify(selected), /secret/);
  const replacement = new AppElement();
  replacement.y = 46;
  initial.isConnected = false;
  nodes = [replacement];
  eventPort.onmessage({ data: { type: "measure" } });
  await new Promise((resolve) => setTimeout(resolve, 120));
  const rebound = messages.shift();
  assert.equal(rebound?.handle, selected?.handle);
  assert.equal((rebound?.rect as { y: number }).y, 46);
  nodes = [replacement, new AppElement()];
  eventPort.onmessage({ data: { type: "measure" } });
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(messages.shift()?.missing, true);
  nodes.pop();
  eventPort.onmessage({ data: { type: "measure" } });
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(messages.shift()?.missing, true);
  handlers.get("pagehide")?.({});
  assert(closed && disconnected && !listeners);
  assert.equal(click(replacement), false);
});

test("thin drag regions survive fractional fit scaling without accepting zero area or pointer jitter", async () => {
  const { point, dragRegion } = await model();
  const viewport = { width: 400, height: 800 };
  const bounds = { left: 17, top: 29, width: 150, height: 300 };
  const at = (x: number, y: number) =>
    point(17 + x * 0.375, 29 + y * 0.375, bounds, viewport);
  const start = at(10, 12);
  assert.equal(dragRegion(start, at(11, 112), bounds, viewport)?.rect.width, 1);
  assert.equal(
    dragRegion(at(110, 13), start, bounds, viewport)?.rect.height,
    1,
  );
  assert.equal(dragRegion(start, at(10, 112), bounds, viewport), undefined);
  assert.equal(dragRegion(start, at(110, 12), bounds, viewport), undefined);
  assert.equal(dragRegion(start, at(12, 14), bounds, viewport), undefined);
  assert.equal(dragRegion(start, start, bounds, viewport), undefined);
});

test("bridge keyboard navigation stays in selection mode, wraps, skips private targets and restores interaction on Escape", async () => {
  const events = new Map<string, (event: Record<string, unknown>) => void>();
  const messages: Record<string, unknown>[] = [];
  const parent = {};
  const scroll: string[] = [];
  const overlay = new Set();
  class Target {
    isConnected = true;
    localName = "button";
    constructor(
      readonly key: string,
      readonly hidden = false,
    ) {}
    closest() {
      return this.hidden ? this : undefined;
    }
    getClientRects() {
      return [this.getBoundingClientRect()];
    }
    getBoundingClientRect() {
      return { x: 4, y: 5, width: 20, height: 12 };
    }
    getAttribute() {
      return this.key;
    }
    scrollIntoView() {
      scroll.push(this.key);
    }
  }
  const first = new Target("first");
  const last = new Target("last");
  const nodes = [first, new Target("private", true), last];
  const port: {
    postMessage: (value: Record<string, unknown>) => number;
    onmessage?: (event: { data: { type: string; active: boolean } }) => void;
  } = {
    postMessage: (value) => messages.push(value),
  };
  runInNewContext(await readFile("media/bridge.js", "utf8"), {
    window: {
      parent,
      addEventListener: (
        type: string,
        fn: (event: Record<string, unknown>) => void,
      ) => events.set(type, fn),
    },
    document: {
      documentElement: {
        append: (node: unknown) => overlay.add(node),
        getAttribute: () => null,
      },
      querySelectorAll: (selector: string) =>
        selector === "body *"
          ? nodes
          : nodes.filter((node) => selector.includes(`"${node.key}"`)),
      createElement: () => {
        const node = {
          style: {},
          textContent: "",
          setAttribute() {},
          remove: () => overlay.delete(node),
        };
        return node;
      },
    },
    location: { pathname: "/", search: "", hash: "" },
    Element: Target,
    getComputedStyle: () => ({ visibility: "visible" }),
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval() {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  events.get("message")?.({
    source: parent,
    origin: "vscode-webview://test",
    data: { type: "lumorca:connect", version: 1 },
    ports: [port],
  });
  messages.shift();
  port.onmessage?.({ data: { type: "mode", active: true } });
  const key = (value: string, shiftKey = false, repeat = false) => {
    let stopped = false;
    events.get("keydown")?.({
      type: "keydown",
      key: value,
      shiftKey,
      repeat,
      target: {},
      isTrusted: true,
      cancelable: true,
      stopImmediatePropagation() {
        stopped = true;
      },
      preventDefault() {},
    });
    return stopped;
  };
  assert(key("Tab"));
  assert.equal(overlay.size, 2);
  assert(key("Enter"));
  assert(key("Enter", false, true));
  assert(key("Tab", true));
  assert(key(" "));
  assert(key("Tab"));
  assert.deepEqual(scroll, ["first", "last", "first"]);
  assert.deepEqual(
    messages.map((item) => item.key),
    ["first", "last"],
  );
  assert(key("Escape"));
  assert.equal(messages.at(-1)?.type, "exit");
  assert.equal(overlay.size, 0);
  assert.equal(key("Tab"), false);
  assert.equal(key(" "), false);
});
