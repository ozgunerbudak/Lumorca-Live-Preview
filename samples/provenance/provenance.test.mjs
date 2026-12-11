import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { provenanceFor } from "./provenance.mjs";

const fixture = dirname(fileURLToPath(import.meta.url));

test("static annotations resolve to real source lines and outside paths yield no entries", async () => {
  const proof = await provenanceFor(fixture);
  const [entry] = await proof.indexStatic(join(fixture, "index.html"));
  assert.equal(entry.key, "experiment-banner");
  assert.deepEqual(await proof.resolve(entry.id), {
    status: "verified",
    file: "index.html",
    line: 8,
  });
  assert.deepEqual(
    await proof.indexStatic(join(fixture, "../static/index.html")),
    [],
  );
  assert.deepEqual(await proof.resolve("../../outside"), {
    status: "unavailable",
  });
});

test("JSX and TSX provenance are served in dev, refreshed after edits, and excluded from production", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "lumorca-provenance-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const name of ["index.html", "main.jsx", "revenue.tsx"])
    await cp(join(fixture, name), join(root, name));

  const proof = await provenanceFor(root);
  const require = createRequire(
    new URL("../vite/package.json", import.meta.url),
  );
  const { build, createServer, normalizePath } = await import(
    pathToFileURL(require.resolve("vite")).href
  );
  const { default: react } = await import(
    pathToFileURL(require.resolve("@vitejs/plugin-react")).href
  );
  const options = () => ({
    root,
    configFile: false,
    plugins: [proof.plugin, react()],
    resolve: {
      alias: {
        react: normalizePath(dirname(require.resolve("react/package.json"))),
        "react-dom": normalizePath(
          dirname(require.resolve("react-dom/package.json")),
        ),
      },
    },
  });
  const dev = await createServer({
    ...options(),
    server: { host: "127.0.0.1", port: 0 },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const ids = (code) =>
    Array.from(
      code.matchAll(/["']?data-lumorca-source["']?\s*:\s*"([a-f0-9]+)"/g),
      (match) => match[1],
    );
  try {
    await dev.listen();
    const address = dev.httpServer.address();
    const origin = `http://127.0.0.1:${address.port}`;
    const read = async (path) => {
      const result = await fetch(origin + path);
      assert.equal(result.status, 200);
      return result.text();
    };
    const [jsx] = ids(await read("/main.jsx"));
    assert.equal((await proof.resolve(jsx)).file, "main.jsx");
    const [card, dashboard, details] = ids(await read("/revenue.tsx"));
    assert(card && dashboard && details);
    assert.deepEqual(await proof.resolve(card), {
      status: "verified",
      file: "revenue.tsx",
      line: 4,
    });
    assert.equal((await proof.resolve(card, 2)).status, "uncertain");
    assert.equal((await proof.resolve(details)).file, "revenue.tsx");
    const file = join(root, "revenue.tsx");
    await writeFile(file, "\n" + (await readFile(file, "utf8")));
    assert.equal((await proof.resolve(card)).status, "uncertain");
    let changed;
    for (let attempt = 0; attempt < 20; attempt++) {
      changed = await read("/revenue.tsx?t=" + Date.now());
      if ((await proof.resolve(card)).line === 5) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert(
      ids(changed).includes(card),
      "HMR-style source refresh keeps the explicit token",
    );
    assert.equal((await proof.resolve(card)).line, 5);
  } finally {
    await dev.close();
  }
  const result = await build({
    ...options(),
    build: { write: false, minify: false },
  });
  assert(result.output.some((item) => item.type === "chunk"));
  assert(
    result.output.every(
      (item) =>
        item.type !== "chunk" || !item.code.includes("data-lumorca-source"),
    ),
  );
});
