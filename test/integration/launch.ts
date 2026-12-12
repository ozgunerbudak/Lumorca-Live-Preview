import { downloadAndUnzipVSCode } from "@vscode/test-electron";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join, resolve } from "node:path";

async function run() {
  const root = resolve(__dirname, "../../..");
  const executable =
    process.env.LUMORCA_VSCODE_EXECUTABLE ??
    (await downloadAndUnzipVSCode("1.95.3"));
  const cache = join(root, ".vscode-test");
  await mkdir(cache, { recursive: true });
  const vitePath = pathToFileURL(
    join(root, "samples/vite/node_modules/vite/dist/node/index.js"),
  ).href;
  const { createServer } = await import(vitePath);
  const vite = await createServer({
    root: join(root, "samples/vite"),
    server: { host: "127.0.0.1", port: 0, strictPort: true },
  });
  const profile = await mkdtemp(join(cache, "lumorca-profile-"));
  try {
    await vite.listen();
    const address: unknown = vite.httpServer?.address();
    if (!address || typeof address !== "object" || !("port" in address)) {
      throw new Error("Vite sample did not start.");
    }
    const viteUrl = `http://127.0.0.1:${address.port}/`;
    const response = await fetch(new URL("/src/App.jsx", viteUrl));
    if (!response.ok || !(await response.text()).includes("RefreshReg")) {
      throw new Error("The Vite React Fast Refresh transform was unavailable.");
    }
    await new Promise<void>((resolve, reject) => {
      const editor = spawn(
        executable,
        [
          "--new-window",
          "--skip-welcome",
          "--skip-release-notes",
          "--disable-updates",
          "--disable-extensions",
          `--user-data-dir=${profile}`,
          `--extensions-dir=${join(profile, "extensions")}`,
          `--extensionDevelopmentPath=${root}`,
          `--extensionTestsPath=${join(__dirname, "suite.js")}`,
        ],
        {
          stdio: "inherit",
          env: { ...process.env, LUMORCA_TEST_VITE_URL: viteUrl },
        },
      );
      editor.once("error", (error) => {
        process.exitCode = 1;
        reject(error);
      });
      editor.once("close", (code, signal) => {
        if (code === 0) resolve();
        else {
          process.exitCode = 1;
          reject(new Error(`VS Code exited with ${code ?? signal}`));
        }
      });
    });
  } finally {
    await vite.close();
    await rm(profile, { force: true, recursive: true, maxRetries: 5 });
  }
}

run().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
