import { strict as assert } from "node:assert";
import { spawn, spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { discoverProject, reportedAddress } from "../../src/frameworks";
import { probe } from "../../src/server";

async function run() {
  interface Fixture {
    name: string;
    assembly?: string;
    cli?: string;
    args?: string[];
    component?: string;
    title: RegExp;
  }
  const labs = "samples/frameworks";
  const vitePath = `${labs}/node_modules/vite/bin/vite.js`;
  const viteArgs = ["--host", "127.0.0.1", "--port", "0", "--strictPort"];
  const labsFixtures: Record<string, Fixture> = {
    vue: {
      name: "Vue/Vite",
      cli: vitePath,
      args: viteArgs,
      component: "/App.vue",
      title: /Lumorca Vue fixture/,
    },
    svelte: {
      name: "Svelte/Vite",
      cli: vitePath,
      args: viteArgs,
      component: "/App.svelte",
      title: /Lumorca Svelte fixture/,
    },
    sveltekit: {
      name: "SvelteKit",
      cli: vitePath,
      args: viteArgs,
      title: /Lumorca SvelteKit fixture/,
    },
    angular: {
      name: "Angular",
      cli: `${labs}/node_modules/@angular/cli/bin/ng.js`,
      args: ["serve", "--host", "127.0.0.1", "--port", "0"],
      component: "/main.js",
      title: /Lumorca Angular fixture/,
    },
  };
  const fixtures: Record<string, Fixture> = {
    ...labsFixtures,
    next: {
      name: "Next.js",
      cli: "samples/next/node_modules/next/dist/bin/next",
      args: ["dev", "--webpack", "--hostname", "127.0.0.1", "--port", "0"],
      title: /Next.js örneği/,
    },
    dotnet: {
      name: "ASP.NET Core MVC",
      assembly: "Lumorca.Mvc.dll",
      title: /ASP.NET Core MVC örneği/,
    },
    razor: {
      name: "ASP.NET Core Razor Pages",
      assembly: "Lumorca.Razor.dll",
      title: /Razor Pages/,
    },
    blazor: { name: "Blazor", assembly: "Lumorca.Blazor.dll", title: /Blazor/ },
  };
  const kind = process.argv[2];
  const definition = fixtures[kind];
  assert(definition);
  const lab = Object.hasOwn(labsFixtures, kind);
  const cwd = resolve(lab ? labs : "samples", kind);
  const project = await discoverProject(
    lab ? resolve(labs) : cwd,
    join(cwd, "package.json"),
  );
  assert.equal(project?.framework.id, definition.name);
  assert.equal(project.tooling, "ready");
  const args = definition.cli
    ? [resolve(definition.cli), ...(definition.args ?? [])]
    : [
        join(cwd, "bin/Debug/net8.0", definition.assembly ?? ""),
        "--urls",
        "http://127.0.0.1:0",
      ];
  const child = spawn(definition.cli ? process.execPath : "dotnet", args, {
    cwd,
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      NG_CLI_ANALYTICS: "false",
    },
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
        assert.equal(redirect.status, lab ? 200 : 307);
        const final =
          kind === "blazor" ? new URL("/tr", address) : await probe(address);
        if (kind === "blazor") {
          // Server-side Blazor sets its own frame-ancestors policy. The existing
          // external browser action remains available; the Webview must refuse it.
          await assert.rejects(probe(address), /restricts embedding/);
          assert.equal(
            new URL(redirect.headers.get("location") ?? "", address).href,
            final.href,
          );
        }
        assert.equal(final.pathname, lab ? "/" : "/tr");
        const page = await fetch(
          definition.component ? new URL(definition.component, final) : final,
        );
        assert.equal(page.status, 200);
        assert.match(await page.text(), definition.title);
        console.log(
          `${project.framework.id}: dynamic URL discovery and ${kind === "blazor" ? "307, external HTTP and framing enforcement" : lab ? "page or module" : "307 and final page"} passed.`,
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
      if (process.platform === "win32" && definition.cli) {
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
