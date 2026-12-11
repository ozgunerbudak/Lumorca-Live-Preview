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
