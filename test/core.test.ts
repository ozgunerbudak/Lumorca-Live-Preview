import { strict as assert } from "node:assert";
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createServer, request, type RequestListener } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { runInNewContext } from "node:vm";
import {
  action,
  boundedInteger,
  DebouncedReload,
  detectProject,
  localUrl,
  relevantFile,
} from "../src/project";
import { assertAvailable, probe, startStatic } from "../src/server";

test("detects static and Vite samples and tolerates unsupported folders", async () => {
  assert.equal(await detectProject(resolve("samples/static")), "static");
  assert.equal(await detectProject(resolve("samples/vite")), "vite");
  assert.equal(await detectProject(resolve("docs")), "unknown");
});

test("validates settings, loopback URLs, and untrusted webview messages", () => {
  assert.equal(boundedInteger(5173, 1024, 65535), 5173);
  for (const value of [NaN, Infinity, "5173", 12, 5173.5, 65536]) {
    assert.throws(() => boundedInteger(value, 1024, 65535));
  }
  for (const url of [
    "http://127.0.0.1:3000/",
    "http://localhost/",
    "https://[::1]:4000/path#route",
  ]) {
    assert.equal(localUrl(url).href, url);
  }
  for (const url of [
    "http://localhost.example.org/",
    "http://127.0.0.2/",
    "http://localhost@remote.example/",
    "file:///index.html",
    "https://user:pass@localhost/",
    "javascript:alert(1)",
    "http://0.0.0.0:5173/",
  ]) {
    assert.throws(() => localUrl(url));
  }
  assert.equal(action({ action: "refresh" }), "refresh");
  assert.equal(
    action({ action: "external", url: "https://example.com/" }),
    "external",
  );
  for (const message of [
    null,
    "ready",
    {},
    Object.create({ action: "ready" }),
    { action: "execute" },
  ]) {
    assert.equal(action(message), undefined);
  }
});

test("filters file events and coalesces saves, disposing pending reloads", async () => {
  for (const path of [
    "src/App.tsx",
    "assets\\logo.svg",
    "index.html",
    "styles/main.css",
  ]) {
    assert.equal(relevantFile(path), true, path);
  }
  for (const path of [
    "node_modules/vite/index.js",
    "app\\dist\\bundle.js",
    ".git/config.json",
    "../outside.html",
    ".env",
  ]) {
    assert.equal(relevantFile(path), false, path);
  }
  const reload = new DebouncedReload();
  const seen: string[] = [];
  reload.schedule(10, () => seen.push("stale"));
  reload.schedule(10, () => seen.push("current"));
  await wait(45);
  assert.deepEqual(seen, ["current"]);
  reload.schedule(10, () => seen.push("after close"));
  reload.dispose();
  await wait(40);
  assert.deepEqual(seen, ["current"]);
});

function rawGet(url: URL, path: string, host = url.host) {
  return new Promise<number | undefined>((resolve, reject) => {
    const req = request(url, { path, headers: { Host: host } }, (res) => {
      res.resume();
      res.once("end", () => resolve(res.statusCode));
    });
    req.on("error", reject);
    req.end();
  });
}

test("serves project assets only, rejects private and outside files, and releases port", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "lumorca-test-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const root = join(temp, "project");
  await mkdir(root);
  await writeFile(join(root, "index.html"), '<script src="app.js"></script>');
  await writeFile(join(root, "app.js"), 'document.title = "Ready";');
  await writeFile(join(root, "package.json"), "{}");
  await writeFile(join(root, ".env"), "test");
  await writeFile(join(temp, "outside.html"), "outside");
  const server = await startStatic(root);
  t.after(() => server.dispose());
  await probe(server.url);
  assert.match(await (await fetch(server.url)).text(), /app\.js/);
  const script = await fetch(new URL("app.js", server.url));
  assert.match(script.headers.get("content-type") ?? "", /javascript/);
  assert.match(await script.text(), /Ready/);
  assert.equal((await fetch(server.url, { method: "POST" })).status, 405);
  for (const path of [
    "/.env",
    "/%2egit/config",
    "/%2e%2e/outside.html",
    "/package.json",
    "/app.js%3asecret",
    "/%5capp.js",
  ]) {
    assert.equal(await rawGet(server.url, path), 403, path);
  }
  assert.equal(await rawGet(server.url, "/", "untrusted.example"), 403);
  if (process.platform !== "win32") {
    await symlink(join(temp, "outside.html"), join(root, "leak.html"));
    assert.equal(await rawGet(server.url, "/leak.html"), 403);
  }
  const port = Number(server.url.port);
  await assert.rejects(assertAvailable(port), /in use/);
  assert.equal(await rawGet(server.url, "/"), 200);
  server.dispose();
  await assertAvailable(port);
  await assert.rejects(probe(server.url));
});

async function localServer(handler: RequestListener) {
  const server = createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert(address && typeof address !== "string");
  return { server, url: new URL(`http://127.0.0.1:${address.port}`) };
}

test("probes existing servers, preserves framing policies, and recovers from errors", async (t) => {
  let outcome = 503;
  const { server, url } = await localServer((req, res) => {
    if (req.url === "/redirect")
      return res.writeHead(302, { Location: "https://example.com" }).end();
    if (req.url === "/framing")
      return res.writeHead(200, { "X-Frame-Options": "DENY" }).end();
    if (req.url === "/csp")
      return res
        .writeHead(200, { "Content-Security-Policy": "frame-ancestors 'self'" })
        .end();
    return res.writeHead(outcome).end();
  });
  t.after(() => server.close());
  await assert.rejects(probe(url), /503/);
  outcome = 200;
  await probe(url);
  await assert.rejects(probe(new URL("/redirect", url)), /loopback/);
  await assert.rejects(probe(new URL("/framing", url)), /restricts embedding/);
  await assert.rejects(probe(new URL("/csp", url)), /restricts embedding/);
  await assert.rejects(probe(url, AbortSignal.abort()), { name: "AbortError" });
});

test("webview restores viewport state, rejects forged status and sizes content before scaling", async () => {
  const listeners = new Map<string, (event?: unknown) => void>();
  const element = () => ({
    hidden: false,
    type: "text",
    checked: false,
    value: "",
    valueAsNumber: NaN,
    textContent: "",
    style: {} as Record<string, string>,
    src: "",
    contentWindow: {},
    clientWidth: 300,
    clientHeight: 400,
    checkValidity: () => true,
    onclick: undefined as (() => void) | undefined,
    change: () => listeners.get("change")?.(),
    addEventListener: (event: string, cb: () => void) =>
      listeners.set(event, cb),
  });
  const ids = [
    "mode",
    "landscape",
    "fit",
    "width",
    "height",
    "preview",
    "stage",
    "frame-box",
    "status",
    "orientation",
    "custom",
    "dimensions",
    "refresh",
    "external",
  ] as const;
  const nodes = Object.fromEntries(ids.map((id) => [id, element()])) as Record<
    (typeof ids)[number],
    ReturnType<typeof element>
  >;
  nodes.landscape.type = nodes.fit.type = "checkbox";
  nodes.width.type = nodes.height.type = "number";
  const messages: unknown[] = [];
  let saved: unknown;
  runInNewContext(await readFile("media/preview.js", "utf8"), {
    acquireVsCodeApi: () => ({
      getState: () => ({ mode: "mobile", landscape: true }),
      setState: (state: unknown) => {
        saved = state;
      },
      postMessage: (message: unknown) => messages.push(message),
    }),
    document: {
      getElementById: (id: keyof typeof nodes) => nodes[id],
      currentScript: { nonce: "test-nonce" },
    },
    ResizeObserver: class {
      observe() {}
    },
    window: {
      addEventListener: (event: string, cb: (event?: unknown) => void) =>
        listeners.set(event, cb),
    },
  });
  assert.equal(JSON.stringify(messages.shift()), '{"action":"ready"}');
  const message = {
    kind: "state",
    state: "ready",
    url: "http://127.0.0.1:3000/",
  };
  listeners.get("message")?.({ source: {}, data: message });
  assert.equal(nodes.preview.src, "");
  listeners.get("message")?.({
    source: {},
    data: { ...message, nonce: "test-nonce" },
  });
  assert.equal(nodes.preview.src, message.url);
  assert.equal(nodes.preview.style.width, "844px");
  assert.equal(nodes.preview.style.height, "390px");
  assert.equal(nodes.dimensions.value, "844 × 390 CSS px");
  assert.equal(parseFloat(nodes["frame-box"].style.width).toFixed(), "300");
  nodes.external.onclick?.();
  assert.equal(JSON.stringify(messages.shift()), '{"action":"external"}');
  nodes.height.value = "900";
  nodes.height.valueAsNumber = 900;
  nodes.height.change();
  assert.equal((saved as { height: number }).height, 900);
});
