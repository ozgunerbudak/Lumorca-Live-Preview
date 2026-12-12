import { strict as assert } from "node:assert";
import { spawn, spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { discoverProject, reportedAddress } from "../../src/frameworks";
import { probe } from "../../src/server";

async function run() {
  const kind = process.argv[2];
  assert(
    kind === "next" ||
      kind === "dotnet" ||
      kind === "razor" ||
      kind === "blazor",
  );
  const definition = {
    next: { name: "Next.js", title: /Next.js örneği/ },
    dotnet: {
      name: "ASP.NET Core MVC",
      assembly: "Lumorca.Mvc.dll",
      title: /ASP.NET Core MVC örneği/,
    },
    razor: {
      name: "ASP.NET Core Razor Pages",
      assembly: "Lumorca.Razor.dll",
      title: /Razor Pages örneği/,
    },
    blazor: {
      name: "Blazor",
      assembly: "Lumorca.Blazor.dll",
      title: /Blazor örneği/,
    },
  }[kind];
  const cwd = resolve("samples", kind);
  const project = await discoverProject(cwd);
  assert.equal(project?.framework.id, definition.name);
  assert.equal(project.tooling, "ready");
  const args =
    kind === "next"
      ? [
          join(cwd, "node_modules/next/dist/bin/next"),
          "dev",
          "--webpack",
          "--hostname",
          "127.0.0.1",
          "--port",
          "0",
        ]
      : [
          join(cwd, "bin/Debug/net8.0", definition.assembly ?? ""),
          "--urls",
          "http://127.0.0.1:0",
        ];
  const child = spawn(kind === "next" ? process.execPath : "dotnet", args, {
    cwd,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const log: string[] = [];
  try {
    const address = await new Promise<URL>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Sample server startup timed out")),
        30_000,
      );
      let buffered = "";
      child.stdout.on("data", (chunk: Buffer) => {
        log.push(chunk.toString());
        buffered += chunk.toString();
        const lines = buffered.split(/\r?\n/);
        buffered = lines.pop() ?? "";
        for (const line of lines) {
          const url = reportedAddress(line, project.framework);
          if (url) {
            clearTimeout(timeout);
            resolve(url);
          }
        }
      });
      child.stderr.on("data", (chunk: Buffer) => log.push(chunk.toString()));
      child.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.once("exit", (code) => {
        clearTimeout(timeout);
        reject(new Error(`Sample server exited with ${code}`));
      });
    });
    let failure: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const redirect = await fetch(address, {
          redirect: "manual",
          signal: AbortSignal.timeout(10000),
        });
        assert.equal(redirect.status, 307);
        const final = await probe(address);
        assert.equal(final.pathname, "/tr");
        const page = await fetch(final);
        assert.match(await page.text(), definition.title);
        console.log(
          `${project.framework.id}: dynamic URL discovery, 307 and final page passed.`,
        );
        return;
      } catch (error) {
        failure = error;
        await wait(300);
      }
    }
    throw failure;
  } catch (error) {
    console.error(log.join("").slice(-5000));
    throw error;
  } finally {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      if (process.platform === "win32" && kind === "next") {
        spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
          stdio: "ignore",
        });
      } else {
        child.kill();
      }
    }
    child.stdout.destroy();
    child.stderr.destroy();
  }
}

run().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
