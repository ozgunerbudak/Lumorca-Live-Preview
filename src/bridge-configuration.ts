import {
  chmod,
  link,
  lstat,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { isAbsolute, join, relative } from "node:path";
import { detectProject } from "./project";

const filename = "lumorca-feedback.js";
const begin = "<!-- lumorca:visual-feedback:start -->";
const end = "<!-- lumorca:visual-feedback:end -->";

type Plan = {
  operation: "install" | "remove";
  root: string;
  html: string;
  updated: string;
  mode: number;
  asset: string;
  existing: string | undefined;
};

export type Configuration =
  | { status: "ready" | "manual" | "conflict"; detail: string; plan?: Plan }
  | { status: "available"; detail: string; plan: Plan };

async function regular(root: string, name: string) {
  const path = join(root, name);
  try {
    const stat = await lstat(path);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 2 * 1024 * 1024)
      throw new Error(`${name} is not a supported regular project file.`);
    const resolved = relative(root, await realpath(path));
    if (
      resolved === ".." ||
      resolved.startsWith("../") ||
      resolved.startsWith("..\\") ||
      isAbsolute(resolved)
    )
      throw new Error(`${name} resolves outside this project.`);
    const content = await readFile(path);
    const data = content.toString("utf8");
    if (!content.equals(Buffer.from(data)))
      throw new Error(`${name} must be valid UTF-8.`);
    return { data, mode: stat.mode & 0o777 };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
}

function entryTags(html: string) {
  // Ignore comments and raw-text/RCDATA contents when finding structural tags.
  const tokens =
    /<!--[\s\S]*?-->|<(script|style|title|textarea)\b(?:"[^"]*"|'[^']*'|[^'">])*?>[\s\S]*?<\/\1\s*>|<\/?[a-z][\w:-]*\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi;
  return Array.from(html.matchAll(tokens)).filter(
    (tag) => !tag[0].startsWith("<!--"),
  );
}

function scriptAssets(html: string) {
  return entryTags(html).flatMap(([tag]) => {
    if (!/^<script\s/i.test(tag)) return [];
    const open =
      tag.match(/^<script\b(?:"[^"]*"|'[^']*'|[^'">])*?>/i)?.[0] ?? "";
    const attributes = /^<script\s/i.test(open) ? open.slice(7, -1) : "";
    let src;
    let type = "";
    for (const item of attributes.matchAll(
      /\s*([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,
    )) {
      const name = item[1].toLowerCase();
      const value = item[2] ?? item[3] ?? item[4] ?? "";
      if (name === "src" && src === undefined) src = value;
      if (name === "type") type = value.trim().toLowerCase();
    }
    return src &&
      ["", "module", "text/javascript", "application/javascript"].includes(type)
      ? [{ src, module: type === "module" }]
      : [];
  });
}

export async function inspectBridge(
  rootInput: string,
  bridge: string,
): Promise<Configuration> {
  const root = await realpath(rootInput);
  await regular(root, "package.json");
  const kind = await detectProject(root).catch((error: unknown) => {
    if (error instanceof SyntaxError) return "unknown";
    throw error;
  });
  if (kind === "unknown")
    return {
      status: "manual",
      detail:
        "Choose the root containing index.html and, for Vite, a package.json with a Vite dev script. Other layouts can enroll the bridge manually.",
    };
  const entry = await regular(root, "index.html");
  if (!entry)
    return {
      status: "manual",
      detail:
        "No root index.html was found. Use the manual development-only setup.",
    };
  const html = entry.data;
  const newline = html.includes("\r\n") ? "\r\n" : "\n";
  const managedBlock = (vite: boolean) =>
    [
      begin,
      vite
        ? `<script type="module" src="./${filename}"></script>`
        : `<script src="./${filename}" defer></script>`,
      end,
      "",
    ].join(newline);
  const block = managedBlock(kind === "vite");
  const asset =
    kind === "vite"
      ? `// Lumorca development bridge (Vite)\nif (import.meta.env.DEV) {\n${bridge}\n}\n`
      : bridge;
  const scripts = scriptAssets(html);
  const existing = (await regular(root, filename))?.data;
  const base = { root, html, mode: entry.mode, asset, existing };
  if (html.includes(begin) || html.includes(end)) {
    const known = [managedBlock(false), managedBlock(true)].find((value) =>
      html.includes(value),
    );
    if (
      !known ||
      !scripts.some(({ src }) => src === `./${filename}`) ||
      html.split(begin).length !== 2 ||
      html.split(end).length !== 2
    )
      return {
        status: "conflict",
        detail:
          "Lumorca markers were edited or duplicated. Inspect index.html and use manual setup.",
      };
    const plan: Plan = {
      ...base,
      operation: "remove",
      updated: html.replace(known, ""),
    };
    return existing === asset && known === block
      ? {
          status: "ready",
          detail: "Lumorca-managed visual feedback is configured.",
          plan,
        }
      : {
          status: "conflict",
          detail:
            "The managed bridge file is missing, changed, or configured for a different project type. You can remove the intact HTML block and review the bridge file separately.",
          plan,
        };
  }

  if (entryTags(html).some(([tag]) => /^<base(?:\s|\/?>)/i.test(tag)))
    return {
      status: "manual",
      detail:
        "This page declares a base URL. Use manual setup to ensure the bridge script resolves to the local development origin.",
    };

  for (const { src, module } of scripts) {
    const name = src.replace(/^\.?\//, "");
    if (/^[\w.-]+\.js$/i.test(name)) {
      const script = (await regular(root, name))?.data;
      if (
        (kind === "static" && script === bridge) ||
        (kind === "vite" && module && script === asset)
      )
        return {
          status: "ready",
          detail:
            "A compatible user-managed bridge is already referenced by index.html.",
        };
      if (/lumorca.*\.js$/i.test(name))
        return {
          status: "conflict",
          detail:
            "An existing Lumorca script reference could not be verified. Inspect it manually before adding another bridge.",
        };
    } else if (
      /lumorca.*(?:bridge|feedback)|(?:bridge|feedback).*lumorca/i.test(src)
    ) {
      return {
        status: "conflict",
        detail:
          "An existing Lumorca script reference uses an unsupported path or URL. Inspect it manually before adding another bridge.",
      };
    }
  }

  if (kind === "vite") {
    for (const name of [
      "vite.config.js",
      "vite.config.mjs",
      "vite.config.cjs",
      "vite.config.ts",
      "vite.config.mts",
      "vite.config.cts",
    ]) {
      const config = (await regular(root, name))?.data;
      if (!config) continue;
      if (!/lumorca-bridge\.js|lumorca-feedback\.js/i.test(config)) continue;
      const devAsset = (await regular(root, "lumorca-bridge.js"))?.data;
      if (
        devAsset === bridge &&
        /apply:\s*["']serve["']/.test(config) &&
        /transformIndexHtml/.test(config)
      )
        return {
          status: "ready",
          detail:
            "A development-only Vite bridge pattern was found. Runtime availability is confirmed in the preview.",
        };
      return {
        status: "conflict",
        detail:
          "Vite configuration references a Lumorca bridge that could not be verified. Inspect it manually before adding another bridge.",
      };
    }
  }
  if (existing !== undefined && existing !== asset)
    return {
      status: "conflict",
      detail: `${filename} already exists with different contents. It will not be overwritten.`,
    };
  const tags = entryTags(html);
  const close = tags.filter(([tag]) => /^<\/head\s*>$/i.test(tag));
  const open = tags.filter(([tag]) => /^<head[\s>]/i.test(tag));
  if (
    open.length !== 1 ||
    close.length !== 1 ||
    open[0].index >= close[0].index ||
    /<template\b|<!--[^]*$/.test(
      html.slice(0, close[0].index).replace(/<!--[\s\S]*?-->/g, ""),
    )
  )
    return {
      status: "manual",
      detail:
        "Use manual setup for HTML without one explicit, unambiguous head element.",
    };
  const insert = close[0].index;
  return {
    status: "available",
    detail: `${kind === "vite" ? "Vite development-only" : "Static HTML"} bridge setup is available.`,
    plan: {
      ...base,
      operation: "install",
      updated: html.slice(0, insert) + block + html.slice(insert),
    },
  };
}

export async function applyBridge(
  plan: Plan,
  allowed: () => boolean = () => true,
) {
  const verify = async () => {
    if (
      !allowed() ||
      (await realpath(plan.root)) !== plan.root ||
      (await regular(plan.root, "index.html"))?.data !== plan.html ||
      (await regular(plan.root, filename))?.data !== plan.existing
    )
      throw new Error(
        "Project files or editor state changed after review. Reopen configuration and review again.",
      );
  };
  await verify();
  const directory = await mkdtemp(join(plan.root, ".lumorca-"));
  const staging = join(directory, "index.html");
  let created = false;
  try {
    await writeFile(staging, plan.updated, { flag: "wx", mode: plan.mode });
    await chmod(staging, plan.mode);
    await verify();
    if (plan.operation === "install" && plan.existing === undefined) {
      const stagedAsset = join(directory, filename);
      await writeFile(stagedAsset, plan.asset, { flag: "wx" });
      await link(stagedAsset, join(plan.root, filename));
      created = true;
    }
    if (
      !allowed() ||
      (await regular(plan.root, "index.html"))?.data !== plan.html ||
      (await regular(plan.root, filename))?.data !==
        (created ? plan.asset : plan.existing)
    )
      throw new Error(
        "Project files changed during setup. Review the configuration again.",
      );
    await rename(staging, join(plan.root, "index.html"));
  } catch (error) {
    if (created) {
      // The asset is inert without the HTML change and may already have been edited or referenced.
      throw new Error(
        "The HTML change failed. The new bridge file was retained for safe reuse. Review setup again.",
        { cause: error },
      );
    }
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}
