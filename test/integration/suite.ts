import { strict as assert } from "node:assert";
import { once } from "node:events";
import { createServer } from "node:http";
import { join } from "node:path";
import * as vscode from "vscode";
import { deactivate, PreviewSession } from "../../src/extension";
import { startStatic, probe } from "../../src/server";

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
