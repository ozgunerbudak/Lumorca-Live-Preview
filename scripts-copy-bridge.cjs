const { copyFileSync } = require("node:fs");
const { join } = require("node:path");

for (const sample of ["samples/static", "samples/vite"]) {
  const { mkdirSync } = require("node:fs");
  const folder = join(__dirname, sample);
  mkdirSync(folder, { recursive: true });
  copyFileSync(
    join(__dirname, "media", "bridge.js"),
    join(folder, "lumorca-bridge.js"),
  );
}
