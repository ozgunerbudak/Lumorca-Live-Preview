import { strict as assert } from "node:assert";
import { once } from "node:events";
import { createServer } from "node:http";
import { join } from "node:path";
import * as vscode from "vscode";
import { deactivate, PreviewSession } from "../../src/extension";
import { startStatic, probe } from "../../src/server";
import { render } from "../../src/view";
import { visualCopy } from "../../src/visual-clipboard";
import { visualFixture } from "./visual-fixture";

export async function run() {
  const extension = vscode.extensions.getExtension(
    "lumorca.lumorca-live-preview",
  );
  assert(extension, "Extension manifest was loaded");
  await extension.activate();
  assert(extension.isActive);
  const commands = await vscode.commands.getCommands();
  for (const command of [
    "lumorca.open",
    "lumorca.refresh",
    "lumorca.restart",
    "lumorca.exportBridge",
    "lumorca.configureVisualFeedback",
  ]) {
    assert(commands.includes(command), `Missing command: ${command}`);
  }
  assert(vscode.workspace.isTrusted, "The empty development window is trusted");
  assert.equal(vscode.workspace.getConfiguration("lumorca").get("port"), 5173);
  const server = await startStatic(
    join(extension.extensionPath, "samples", "static"),
  );
  try {
    await probe(server.url);
    const response = await fetch(server.url);
    assert.match(await response.text(), /Lumorca static sample/);
    await verifyWebview(extension.extensionUri);
    await verifyVisualWebview(
      extension.extensionUri,
      new URL("about.html", server.url),
      false,
    );
    await verifyVisualWebview(extension.extensionUri, server.url, true, true);
    const viteUrl = process.env.LUMORCA_TEST_VITE_URL;
    assert(viteUrl, "Vite sample server is available");
    await verifyVisualWebview(extension.extensionUri, new URL(viteUrl), true);
    console.log(
      "Activation, registered commands, configuration, and static serving verified.",
    );
  } finally {
    server.dispose();
    deactivate();
  }
}

async function verifyWebview(extension: vscode.Uri) {
  let rendered!: () => void;
  const rendering = new Promise<void>((resolve) => {
    rendered = resolve;
  });
  const server = createServer((request, response) => {
    if (request.method === "POST" && request.url === "/rendered") {
      response.writeHead(204).end();
      rendered();
      return;
    }
    response
      .writeHead(200, { "Content-Type": "text/html" })
      .end(
        '<!doctype html><title>Webview integration fixture</title><script>fetch("/rendered", {method:"POST"})</script>',
      );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const url = new URL(`http://127.0.0.1:${address.port}/`);
  const output = vscode.window.createOutputChannel("Lumorca Integration Test");
  const dispose = () => {
    server.close();
    server.closeAllConnections();
  };
  let session: PreviewSession | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    session = new PreviewSession(
      extension,
      { kind: "existing", url, nativeHmr: false },
      { url, dispose },
      output,
    );
    await session.connect();
    await Promise.race([
      rendering,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () =>
            reject(
              new Error(
                "The preview frame did not execute the fixture script.",
              ),
            ),
          20000,
        );
      }),
    ]);
    session.dispose();
    assert.equal(
      server.listening,
      false,
      "Disposing the panel released its owned server",
    );
    console.log(
      "VS Code Webview rendered and executed a script inside the sandboxed iframe.",
    );
  } finally {
    clearTimeout(timeout);
    session?.dispose();
    if (server.listening) dispose();
    output.dispose();
  }
}

async function verifyVisualWebview(
  extension: vscode.Uri,
  url: URL,
  bridge: boolean,
  turkish = false,
) {
  const nonce = "visual-integration";
  const panel = vscode.window.createWebviewPanel(
    "lumorca.visual.integration",
    "Visual integration",
    vscode.ViewColumn.One,
    {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(extension, "media")],
    },
  );
  const clipboard: string[] = [];
  const script = `<script nonce="${nonce}">
    const acquire = globalThis.acquireVsCodeApi;
    globalThis.acquireVsCodeApi = () => {
      const api = acquire();
      void (${visualFixture.toString()})(${bridge}, ${turkish}, (error) => api.postMessage({ report: true, error }));
      return api;
    };
  </script>`;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let messages: vscode.Disposable | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      timeout = setTimeout(
        () =>
          reject(
            new Error("Visual Webview fixture did not report: " + url.pathname),
          ),
        35000,
      );
      messages = panel.webview.onDidReceiveMessage(async (message) => {
        if (message?.action === "ready") {
          await panel.webview.postMessage({
            kind: "state",
            nonce,
            state: "ready",
            url: url.href,
          });
        } else if (message?.report) {
          if (message.error)
            reject(new Error(message.error + " (" + url.pathname + ")"));
          else resolve();
        } else {
          const payload = visualCopy(message, nonce);
          if (!payload) return;
          clipboard.push(payload.markdown);
          await panel.webview.postMessage({
            kind: "visual-copy",
            nonce,
            requestId: payload.requestId,
            ok: clipboard.length > 1,
          });
        }
      });
      panel.webview.html = render(
        panel.webview,
        extension,
        url,
        nonce,
        turkish ? "tr" : "en",
      ).replace(
        `<script nonce="${nonce}"`,
        script + `<script nonce="${nonce}"`,
      );
    });
    assert.equal(clipboard.length, 2);
    assert.equal(clipboard[0], clipboard[1]);
    assert.match(clipboard[1], /Kartı küçült 🎨/);
    assert.match(
      clipboard[1],
      turkish
        ? /x 3, y 4, genişlik 35, yükseklik 40/
        : /x 3, y 4, width 35, height 40/,
    );
    assert.match(
      clipboard[1],
      turkish
        ? /Seçim 2[\s\S]*genişlik 1, yükseklik [0-9]+ CSS pikseli[\s\S]*Menüyü genişlet/
        : /Selection 2[\s\S]*width 1, height [0-9]+ CSS px[\s\S]*Menüyü genişlet/,
    );
    console.log(
      `Visual Webview: ${bridge ? "cooperative bridge" : "region fallback"}, region entry, isolated drafts, Unicode review and clipboard retry verified.`,
    );
  } finally {
    clearTimeout(timeout);
    messages?.dispose();
    panel.dispose();
  }
}
