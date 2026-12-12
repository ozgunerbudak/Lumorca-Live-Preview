import { strict as assert } from "node:assert";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { once } from "node:events";
import { messages, selectLanguage, translate } from "../src/i18n";
import { discoverProject, reportedAddress } from "../src/frameworks";
import { previewAddress } from "../src/project";
import { probe } from "../src/server";
import { visualCopy } from "../src/visual-clipboard";

test("English fallback and Turkish catalogs include complete matching placeholders", async () => {
  assert.equal(selectLanguage("auto", "tr-TR"), "tr");
  assert.equal(selectLanguage("auto", "de-DE"), "en");
  assert.equal(selectLanguage("en", "tr"), "en");
  assert.equal(translate("tr", "Fallback {0}", 8), "Fallback 8");
  assert.deepEqual(Object.keys(messages.en), Object.keys(messages.tr));
  for (const [key, value] of Object.entries(messages.tr)) {
    assert(value.trim(), key);
    assert.deepEqual(
      value.match(/\{\d+\}/g)?.sort(),
      key.match(/\{\d+\}/g)?.sort(),
      key,
    );
  }
  for (const file of [
    "src/view.ts",
    "src/extension.ts",
    "src/configure-visual.ts",
    "media/preview.js",
    "media/feedback.js",
    "media/visual-model.js",
  ]) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(/\b(?:t|ui)\(\s*"([^"]+)"/g)) {
      assert(Object.hasOwn(messages.tr, match[1]), `${file}: ${match[1]}`);
    }
  }
  const en = JSON.parse(await readFile("package.nls.json", "utf8"));
  const tr = JSON.parse(await readFile("package.nls.tr.json", "utf8"));
  assert.deepEqual(Object.keys(en), Object.keys(tr));
  const manifest = await readFile("package.json", "utf8");
  for (const [, key] of manifest.matchAll(/"%([^"]+)%"/g)) {
    assert(tr[key] && en[key], key);
  }
  const markdown = "# Geliştirme görevi\n\n> Düğmeyi büyüt.\n";
  assert.equal(
    visualCopy(
      { action: "copyVisualRequest", nonce: "x", requestId: 1, markdown },
      "x",
    )?.markdown,
    markdown,
  );
});

test("nested framework discovery differentiates JavaScript and .NET adapters without executing manifests", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "lumorca-discovery-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [name, deps, script] of [
    ["Next.js", { next: "1" }, "next dev --port 4173"],
    ["Angular", { "@angular/core": "1" }, "ng serve"],
    ["React/Vite", { react: "1", vite: "1" }, "vite"],
    ["Vue/Vite", { vue: "1", vite: "1" }, "vite"],
    ["Svelte/Vite", { svelte: "1", vite: "1" }, "vite"],
    ["SvelteKit", { "@sveltejs/kit": "1", vite: "1" }, "vite"],
  ] as const) {
    const folder = join(root, name.replaceAll("/", "-"));
    const nested = join(folder, "src");
    await mkdir(nested, { recursive: true });
    await writeFile(join(nested, "index.html"), "<!doctype html>");
    await writeFile(
      join(folder, "package.json"),
      JSON.stringify({
        dependencies: deps,
        scripts: { dev: script, start: script },
      }),
    );
    const project = await discoverProject(root, join(nested, "active.js"));
    assert.equal(project?.framework.id, name);
    assert(project.framework.launch);
    if (name === "Next.js") assert.equal(project.candidates[0].port, "4173");
  }
  for (const [name, command] of [
    ["ASP.NET Core MVC", "AddControllersWithViews"],
    ["ASP.NET Core Razor Pages", "AddRazorPages"],
    ["Blazor", "AddRazorComponents"],
  ]) {
    const folder = join(root, command);
    await mkdir(join(folder, "Properties"), { recursive: true });
    await writeFile(
      join(folder, "App.csproj"),
      '<Project Sdk="Microsoft.NET.Sdk.Web"></Project>',
    );
    await writeFile(
      join(folder, "Program.cs"),
      `builder.Services.${command}();`,
    );
    await writeFile(
      join(folder, "Properties/launchSettings.json"),
      JSON.stringify({
        profiles: {
          Local: {
            commandName: "Project",
            applicationUrl: "http://localhost:5138;http://0.0.0.0:5000",
          },
        },
      }),
    );
    const project = await discoverProject(root, join(folder, "Program.cs"));
    assert.equal(project?.framework.id, name);
    assert.equal(project.candidates[0].port, "5138");
    assert.equal(
      reportedAddress(
        "info: Now listening on: http://127.0.0.1:47321",
        project.framework,
      )?.port,
      "47321",
    );
  }
  assert.equal(
    reportedAddress("\u001b[32m- Local: http://localhost:43999\u001b[0m")?.port,
    "43999",
  );
  assert.equal(reportedAddress("Local: http://192.168.0.4:1234"), undefined);
});

test("local redirects resolve framework entry routes and reject unsafe targets, loops and excessive chains", async (t) => {
  const server = createServer((request, response) => {
    const path = request.url ?? "/";
    const redirects: Record<string, [number, string]> = {
      "/": [307, "/tr"],
      "/301": [301, "/302"],
      "/302": [302, "/303"],
      "/303": [303, "/308"],
      "/308": [308, "/tr"],
      "/loop": [307, "/loop#state"],
      "/outside": [307, "https://example.com/"],
      "/secret": [307, "http://secret@127.0.0.1/"],
      "/scheme": [307, "file:///etc/passwd"],
    };
    const redirect = redirects[path];
    if (redirect)
      response.writeHead(redirect[0], { Location: redirect[1] }).end();
    else if (path.startsWith("/hop/"))
      response
        .writeHead(307, { Location: `/hop/${Number(path.slice(5)) + 1}` })
        .end();
    else response.end("OK");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const address = server.address();
  assert(address && typeof address === "object");
  const url = new URL(`http://127.0.0.1:${address.port}`);
  assert.equal((await probe(url)).pathname, "/tr");
  assert.equal((await probe(new URL("/301", url))).pathname, "/tr");
  await assert.rejects(probe(new URL("/loop", url)), /loop/);
  await assert.rejects(probe(new URL("/hop/0", url)), /too many/);
  for (const path of ["/outside", "/secret", "/scheme"])
    await assert.rejects(probe(new URL(path, url)), /loopback/);
  assert.equal(previewAddress("/tr", url).pathname, "/tr");
  assert.equal(
    previewAddress("localhost:3040/tr", url).href,
    "http://localhost:3040/tr",
  );
  assert.throws(() => previewAddress("//example.com/", url), /loopback/);
});
