import { lookup } from "node:dns";
import type { LookupFunction } from "node:net";
import { createServer, get as httpGet, type Server } from "node:http";
import { get as httpsGet } from "node:https";
import { readFile, realpath, stat } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import { localUrl } from "./project";

const mime: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};
const privateSegment =
  /^(?:\.|node_modules$)|(?:\.config\.|\.lock$)|^(?:package(?:-lock)?\.json|(?:ts|js)config\.json)$/i;

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
}

export class PortInUseError extends Error {}

export async function assertAvailable(port: number): Promise<void> {
  const server = createServer();
  try {
    await listen(server, port);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EADDRINUSE") {
      throw new PortInUseError(
        `Port ${port} is in use. Connect to an existing server or choose another port.`,
      );
    }
    throw error;
  }
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

export async function startStatic(root: string) {
  const base = await realpath(root);
  const server = createServer(async (req, res) => {
    const address = server.address();
    if (
      !address ||
      typeof address === "string" ||
      req.headers.host !== `127.0.0.1:${address.port}`
    ) {
      res.writeHead(403).end();
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    try {
      const rawPath = (req.url ?? "").split("?")[0];
      const decoded = decodeURIComponent(rawPath);
      if (
        !decoded.startsWith("/") ||
        /[\\:]/.test(decoded) ||
        Array.from(decoded).some((character) => character.charCodeAt(0) < 32) ||
        decoded.split("/").some((segment) => privateSegment.test(segment))
      ) {
        res.writeHead(403).end();
        return;
      }
      const filename = decoded.endsWith("/") ? decoded + "index.html" : decoded;
      const file = await realpath(resolve(base, "." + filename));
      const inside = relative(base, file);
      if (
        !inside ||
        isAbsolute(inside) ||
        inside.split(sep).some((segment) => privateSegment.test(segment))
      ) {
        res.writeHead(403).end();
        return;
      }
      const contentType = mime[extname(file).toLowerCase()];
      const metadata = await stat(file);
      if (!contentType || !metadata.isFile()) {
        res.writeHead(404).end();
        return;
      }
      const body = req.method === "HEAD" ? undefined : await readFile(file);
      res
        .writeHead(200, {
          "Content-Type": contentType,
          "Content-Length": body?.length ?? metadata.size,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        })
        .end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await listen(server, 0);
  const { port } = server.address() as { port: number };
  return {
    url: new URL(`http://127.0.0.1:${port}/`),
    dispose() {
      server.close();
      server.closeAllConnections();
    },
  };
}

const loopbackLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    const loopback = addresses.filter(
      ({ address }) => address === "::1" || address === "127.0.0.1",
    );
    if (!loopback.length)
      return callback(
        new Error("The hostname did not resolve to loopback."),
        "",
        0,
      );
    if (options.all) callback(null, loopback);
    else callback(null, loopback[0].address, loopback[0].family);
  });
};

export async function probe(input: URL, signal?: AbortSignal): Promise<URL> {
  let url = localUrl(input.href);
  const timeout = AbortSignal.timeout(8000);
  const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const visited = new Set<string>();
  for (let hop = 0; hop <= 5; hop++) {
    const requestUrl = new URL(url);
    requestUrl.hash = "";
    if (visited.has(requestUrl.href))
      throw new Error("The local server returned a redirect loop.");
    visited.add(requestUrl.href);
    const { code, headers } = await new Promise<{
      code: number;
      headers: import("node:http").IncomingHttpHeaders;
    }>((resolve, reject) => {
      const get = url.protocol === "https:" ? httpsGet : httpGet;
      const request = get(
        url,
        { signal: deadline, agent: false, lookup: loopbackLookup },
        (response) => {
          response.destroy();
          resolve({
            code: response.statusCode ?? 0,
            headers: response.headers,
          });
        },
      );
      request.on("error", (error) =>
        reject(
          timeout.aborted ? new Error("The local server timed out.") : error,
        ),
      );
    });
    if ([301, 302, 303, 307, 308].includes(code)) {
      if (!headers.location)
        throw new Error("The local redirect has no destination.");
      if (hop === 5)
        throw new Error("The local server returned too many redirects.");
      url = localUrl(new URL(headers.location, url).href);
      continue;
    }
    if (code < 200 || code >= 300)
      throw new Error(`The server returned HTTP ${code}.`);
    if (
      String(headers["x-frame-options"] ?? "").match(
        /\b(?:deny|sameorigin)\b/i,
      ) ||
      String(headers["content-security-policy"] ?? "").match(
        /(?:^|;)\s*frame-ancestors\s+'(?:none|self)'\s*(?:;|$)/i,
      )
    )
      throw new Error("The page restricts embedding. Use Open in Browser.");
    return url;
  }
  throw new Error("The local server returned too many redirects.");
}
