import { stripVTControlCharacters } from "node:util";
import { access, readdir, readFile, realpath } from "node:fs/promises";
import { delimiter, dirname, isAbsolute, join, relative } from "node:path";
import { localUrl } from "./project";

export interface Framework {
  id: string;
  tool?: "npm" | "dotnet";
  ports: readonly number[];
  hotReload: boolean;
  feedback: "static" | "vite" | "manual";
  launch?: (port: number) => string;
}

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const vite = (id: string): Framework => ({
  id,
  tool: "npm",
  ports: [5173],
  hotReload: true,
  feedback: "vite",
  launch: (port) =>
    `${npm} run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
});
const asp = (id: string): Framework => ({
  id,
  tool: "dotnet",
  ports: [5000, 5001],
  hotReload: true,
  feedback: "manual",
  launch: () =>
    "dotnet watch run --no-launch-profile --urls http://127.0.0.1:0",
});
const next: Framework = {
  id: "Next.js",
  tool: "npm",
  ports: [3000],
  hotReload: true,
  feedback: "manual",
  launch: () => `${npm} run dev -- --hostname 127.0.0.1 --port 0`,
};
const angular: Framework = {
  id: "Angular",
  tool: "npm",
  ports: [4200],
  hotReload: true,
  feedback: "manual",
  launch: () => `${npm} run start -- --host 127.0.0.1 --port 0`,
};
const staticSite: Framework = {
  id: "Static HTML",
  ports: [],
  hotReload: false,
  feedback: "static",
};

export interface Project {
  root: string;
  framework: Framework;
  candidates: URL[];
  tooling: "ready" | "missing" | "dependencies";
}

async function text(root: string, name: string) {
  try {
    return await readFile(join(root, name), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

function inside(root: string, path: string) {
  const rel = relative(root, path);
  return (
    !isAbsolute(rel) &&
    rel !== ".." &&
    !rel.startsWith("../") &&
    !rel.startsWith("..\\")
  );
}

async function present(path: string) {
  return access(path).then(
    () => true,
    () => false,
  );
}

async function toolingStatus(
  root: string,
  boundary: string,
  framework: Framework,
  dependency?: string,
): Promise<Project["tooling"]> {
  if (!framework.tool) return "ready";
  const command =
    process.platform === "win32"
      ? framework.tool === "dotnet"
        ? "dotnet.exe"
        : "npm.cmd"
      : framework.tool;
  const locations = (process.env.PATH ?? "")
    .split(delimiter)
    .filter(isAbsolute);
  if (
    !(
      await Promise.all(locations.map((path) => present(join(path, command))))
    ).some(Boolean)
  )
    return "missing";
  if (dependency) {
    for (let path = root; inside(boundary, path); path = dirname(path)) {
      if (await present(join(path, "node_modules", dependency, "package.json")))
        return "ready";
      if (path === boundary || dirname(path) === path) break;
    }
    return "dependencies";
  }
  return "ready";
}

function urlFor(port: number, secure = false) {
  return localUrl(`${secure ? "https" : "http"}://localhost:${port}/`);
}

async function fromRoot(
  root: string,
  boundary: string,
): Promise<Project | undefined> {
  const files = await readdir(root, { withFileTypes: true });
  const names = new Set(files.map((file) => file.name));
  const pkg = JSON.parse((await text(root, "package.json")) || "{}");
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  let framework: Framework | undefined;
  let dependency: string | undefined;
  let launchScript: unknown;
  const candidates: URL[] = [];
  if (deps.next) {
    framework = next;
    dependency = "next";
    launchScript = pkg?.scripts?.dev;
  } else if (deps["@angular/core"] || names.has("angular.json")) {
    framework = angular;
    dependency = "@angular/cli";
    launchScript = pkg?.scripts?.start;
  } else if (
    deps.vite ||
    [...names].some((name) => /^vite\.config\.[cm]?[jt]s$/.test(name))
  ) {
    framework = vite(
      deps["@sveltejs/kit"]
        ? "SvelteKit"
        : deps.svelte
          ? "Svelte/Vite"
          : deps.vue
            ? "Vue/Vite"
            : deps.react
              ? "React/Vite"
              : "Vite",
    );
    dependency = "vite";
    launchScript = pkg?.scripts?.dev;
  } else {
    const projects = files.filter(
      (file) => file.isFile() && file.name.endsWith(".csproj"),
    );
    if (projects.length === 1) {
      const definition = await text(root, projects[0].name);
      if (/Microsoft\.NET\.Sdk\.(Web|BlazorWebAssembly)\b/i.test(definition)) {
        const pages = await text(root, "Program.cs");
        framework = asp(
          /BlazorWebAssembly|AddRazorComponents|MapRazorComponents|MapBlazorHub|AddServerSideBlazor/i.test(
            definition + pages,
          )
            ? "Blazor"
            : /AddRazorPages|MapRazorPages/i.test(pages) ||
                (names.has("Pages") && !names.has("Controllers"))
              ? "ASP.NET Core Razor Pages"
              : "ASP.NET Core MVC",
        );
        if (/BlazorWebAssembly/i.test(definition))
          framework = { ...framework, launch: undefined };
        try {
          const settings = JSON.parse(
            (await text(root, "Properties/launchSettings.json")) || "{}",
          );
          for (const profile of Object.values(settings.profiles ?? {}).slice(
            0,
            12,
          )) {
            const entry = profile as {
              commandName?: string;
              applicationUrl?: string;
            };
            if (
              entry?.commandName !== "Project" ||
              typeof entry.applicationUrl !== "string"
            )
              continue;
            for (const value of entry.applicationUrl.split(";").slice(0, 6)) {
              try {
                candidates.push(localUrl(value));
              } catch {
                /* Ignore public bindings. */
              }
            }
          }
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }
    }
  }
  if (
    !framework &&
    files.some((file) => file.isFile() && file.name === "index.html")
  )
    framework = staticSite;
  if (!framework) return;
  if (framework.tool === "npm") {
    if (typeof launchScript !== "string")
      framework = { ...framework, launch: undefined };
    else {
      const port = launchScript.match(
        /(?:^|\s)(?:--port(?:=|\s+)|-p\s+)([0-9]{1,5})(?=\s|$)/,
      );
      if (port && Number(port[1]) > 0 && Number(port[1]) <= 65535)
        candidates.push(urlFor(Number(port[1])));
    }
  }
  for (const port of framework.ports)
    candidates.push(urlFor(port, framework.tool === "dotnet" && port === 5001));
  return {
    root,
    framework,
    candidates,
    tooling: await toolingStatus(root, boundary, framework, dependency),
  };
}

export async function discoverProject(
  workspace: string,
  activeFile?: string,
): Promise<Project | undefined> {
  const boundary = await realpath(workspace);
  const active = activeFile
    ? await realpath(dirname(activeFile)).catch(() => boundary)
    : boundary;
  let fallback: Project | undefined;
  for (
    let path = inside(boundary, active) ? active : boundary;
    inside(boundary, path);
    path = dirname(path)
  ) {
    const project = await fromRoot(path, boundary);
    if (project?.framework.tool) return project;
    fallback ??= project;
    if (path === boundary || dirname(path) === path) break;
  }
  return fallback;
}

export function reportedAddress(
  line: string,
  framework?: Framework,
): URL | undefined {
  const clean = stripVTControlCharacters(line);
  const matches =
    framework?.tool === "dotnet"
      ? /Now listening on:\s*(https?:\/\/[^\s]+)/i.exec(clean)
      : /(?:\bLocal:\s*|Server running at\s*)(https?:\/\/[^\s]+)/i.exec(clean);
  if (!matches) return;
  try {
    const url = localUrl(matches[1]);
    if (url.port === "0") return;
    return url;
  } catch {
    return;
  }
}
