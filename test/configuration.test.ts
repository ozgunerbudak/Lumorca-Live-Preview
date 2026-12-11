import { strict as assert } from "node:assert";
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { applyBridge, inspectBridge } from "../src/bridge-configuration";

const bridge = "// release bridge\n";
const html =
  "<!doctype html><html><head><title>Custom</title><!-- </head> --></head><body>App</body></html>";
async function project(t: TestContext, source = html) {
  const root = await mkdtemp(join(tmpdir(), "lumorca-setup-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const index = join(root, "index.html");
  await writeFile(index, source);
  return { root, index, asset: join(root, "lumorca-feedback.js") };
}

test("static configuration previews without writing, is idempotent, and removes only the owned HTML block", async (t) => {
  const { root, index, asset } = await project(t);
  const setup = await inspectBridge(root, bridge);
  assert.equal(setup.status, "available");
  assert.equal(await readFile(index, "utf8"), html);
  await assert.rejects(readFile(asset), { code: "ENOENT" });
  assert(setup.plan);
  await applyBridge(setup.plan);
  const updated = await readFile(index, "utf8");
  assert.match(
    updated,
    /<!-- <\/head> --><!-- lumorca:visual-feedback:start -->/,
  );
  assert.equal(await readFile(asset, "utf8"), bridge);
  const remove = await inspectBridge(root, bridge);
  assert.equal(remove.status, "ready");
  assert.equal(remove.plan?.operation, "remove");
  await writeFile(
    index,
    updated.replace("<body>App", "<body>Other user edits"),
  );
  await writeFile(asset, bridge + "// independent changes");
  assert(remove.plan);
  await assert.rejects(applyBridge(remove.plan), /changed after review/);
  const current = await inspectBridge(root, bridge);
  assert.equal(current.status, "conflict");
  assert(current.plan);
  await applyBridge(current.plan);
  assert.equal(
    await readFile(index, "utf8"),
    html.replace("App", "Other user edits"),
  );
  assert.match(await readFile(asset, "utf8"), /independent changes/);
});

test("Vite installation preserves configuration and wraps the bridge in a compile-time dev guard", async (t) => {
  const { root, index, asset } = await project(t);
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      scripts: { dev: "vite" },
      devDependencies: { vite: "^7" },
    }),
  );
  const config = "export default { server: { port: 4020 } };\n";
  await writeFile(join(root, "vite.config.mjs"), config);
  const result = await inspectBridge(root, bridge);
  assert(result.plan);
  await applyBridge(result.plan);
  assert.match(await readFile(index, "utf8"), /type="module"/);
  assert.match(await readFile(asset, "utf8"), /if \(import.meta.env.DEV\)/);
  assert.equal(await readFile(join(root, "vite.config.mjs"), "utf8"), config);
});

test("existing bridge references, unexpected files, template layouts and unapproved edits are handled safely", async (t) => {
  const { root, asset, index } = await project(t);
  await writeFile(join(root, "custom.js"), bridge);
  await writeFile(
    index,
    html.replace(
      "</head><body>",
      '<script src="./custom.js"></script></head><body>',
    ),
  );
  assert.equal((await inspectBridge(root, bridge)).status, "ready");
  await writeFile(
    index,
    html.replace(
      "</head><body>",
      '<script src="https://other/lumorca-bridge.js"></script></head><body>',
    ),
  );
  assert.equal((await inspectBridge(root, bridge)).status, "conflict");
  await writeFile(
    index,
    html.replace("<head>", '<head><base href="https://elsewhere.example/">'),
  );
  assert.equal((await inspectBridge(root, bridge)).status, "manual");
  await writeFile(index, "<p>No head</p>");
  assert.equal((await inspectBridge(root, bridge)).status, "manual");
  await writeFile(index, html);
  const result = await inspectBridge(root, bridge);
  assert(result.plan);
  await assert.rejects(
    applyBridge(result.plan, () => false),
    /changed after review/,
  );
  await assert.rejects(readFile(asset), { code: "ENOENT" });
  await writeFile(asset, "// user's unrelated existing script");
  assert.equal((await inspectBridge(root, bridge)).status, "conflict");
});

test("an interrupted install leaves an inert, reusable asset and preserves the original HTML", async (t) => {
  const { root, index, asset } = await project(t);
  const result = await inspectBridge(root, bridge);
  assert(result.plan);
  let calls = 0;
  await assert.rejects(
    applyBridge(result.plan, () => ++calls < 3),
    /retained for safe reuse/,
  );
  assert.equal(await readFile(index, "utf8"), html);
  assert.equal(await readFile(asset, "utf8"), bridge);
  assert.deepEqual((await readdir(root)).sort(), [
    "index.html",
    "lumorca-feedback.js",
  ]);
  const retry = await inspectBridge(root, bridge);
  assert(retry.plan);
  await applyBridge(retry.plan);
  assert.equal((await inspectBridge(root, bridge)).status, "ready");
});

test(
  "configuration refuses symlinked assets",
  { skip: process.platform === "win32" },
  async (t) => {
    const { root, asset, index } = await project(t);
    await symlink(index, asset);
    await assert.rejects(
      inspectBridge(root, bridge),
      /not a supported regular project file/,
    );
  },
);
