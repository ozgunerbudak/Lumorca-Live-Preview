import { strict as assert } from "node:assert";
import { test } from "node:test";
import { openExternalPreview } from "./external.mjs";

test("external provider requires approval and disposes its owned process", async () => {
  const plan = {
    executable: process.execPath,
    args: ["-e", "setInterval(() => {}, 1000)"],
    cwd: process.cwd(),
  };
  assert.equal(
    await openExternalPreview("desktop", plan, () => false),
    undefined,
  );
  const preview = await openExternalPreview(
    "desktop",
    plan,
    (entry) => entry.executable === process.execPath,
  );
  assert(preview);
  assert.equal(preview.surface.type, "external");
  assert(Number.isInteger(preview.surface.pid));
  preview.dispose();
  await preview.completed;
});
