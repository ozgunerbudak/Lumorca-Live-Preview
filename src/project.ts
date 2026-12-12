import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

export function localUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("Enter an HTTP(S) loopback URL without credentials.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.username ||
    url.password
  ) {
    throw new Error("Enter an HTTP(S) loopback URL without credentials.");
  }
  return url;
}

export function previewAddress(value: string, current: URL) {
  const input = value.trim();
  if (!input) throw new Error("The entered address is invalid.");
  const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/?#]|$)/i;
  const candidate = localHost.test(input) ? `http://${input}` : input;
  try {
    return localUrl(new URL(candidate, current).href);
  } catch {
    throw new Error("Enter an HTTP(S) loopback URL without credentials.");
  }
}

export function boundedInteger(
  value: unknown,
  min: number,
  max: number,
): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(`Enter a whole number between ${min} and ${max}.`);
  }
  return value;
}

export async function detectProject(
  root: string,
): Promise<"vite" | "static" | "unknown"> {
  const files = await readdir(root);
  if (files.includes("package.json")) {
    const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    if (
      typeof pkg?.scripts?.dev === "string" &&
      (pkg.dependencies?.vite ||
        pkg.devDependencies?.vite ||
        files.some((file) => /^vite\.config\.[cm]?[jt]s$/.test(file)))
    ) {
      return "vite";
    }
  }
  if (
    files.includes("index.html") &&
    (await stat(join(root, "index.html"))).isFile()
  ) {
    return "static";
  }
  return "unknown";
}

export function relevantFile(path: string): boolean {
  return (
    !/(^|[/\\])(?:\.[^/\\]+|node_modules|dist|build|coverage)(?:[/\\]|$)/i.test(
      path,
    ) &&
    /\.(?:[cm]?[jt]sx?|vue|svelte|html?|css|scss|sass|less|json|svg|png|jpe?g|webp|gif|ico|woff2?|avif|wasm|mdx|cs|cshtml|razor)$/i.test(
      path,
    )
  );
}

export class DebouncedReload {
  private timer?: ReturnType<typeof setTimeout>;
  schedule(delay: number, reload: () => void): void {
    this.dispose();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      reload();
    }, delay);
  }
  dispose(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}

export function action(
  message: unknown,
): "ready" | "refresh" | "external" | undefined {
  if (
    typeof message !== "object" ||
    message === null ||
    !Object.hasOwn(message, "action")
  )
    return;
  const value = (message as Record<string, unknown>).action;
  if (value === "ready" || value === "refresh" || value === "external")
    return value;
}
