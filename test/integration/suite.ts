import { strict as assert } from "node:assert";
import { join } from "node:path";
import * as vscode from "vscode";
import { deactivate } from "../../src/extension";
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
    console.log(
      "Activation, registered commands, configuration, and static serving verified.",
    );
  } finally {
    server.dispose();
    deactivate();
  }
}
