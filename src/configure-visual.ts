import { discoverProject } from "./frameworks";
import { ui } from "./locale";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  applyBridge,
  inspectBridge,
  type Configuration,
} from "./bridge-configuration";

export async function configureVisual(extension: vscode.Uri) {
  const folders = (vscode.workspace.workspaceFolders ?? []).filter(
    (folder) => folder.uri.scheme === "file",
  );
  if (!folders.length) {
    void vscode.window.showInformationMessage(
      ui(
        "Open a local project folder to configure element selection. Regions work without setup.",
      ),
    );
    return;
  }
  const active = vscode.window.activeTextEditor?.document.uri;
  let folder = active && vscode.workspace.getWorkspaceFolder(active);
  if (!folder && folders.length === 1) folder = folders[0];
  if (!folder) {
    const picked = await vscode.window.showQuickPick(
      folders.map((item) => ({
        label: item.name,
        description: item.uri.fsPath,
        folder: item,
      })),
      { placeHolder: ui("Choose a project for visual feedback") },
    );
    folder = picked?.folder;
  }
  if (!folder || folder.uri.scheme !== "file") return;

  const bridge = await readFile(
    vscode.Uri.joinPath(extension, "media", "bridge.js").fsPath,
    "utf8",
  );
  const project = await discoverProject(
    folder.uri.fsPath,
    active?.scheme === "file" ? active.fsPath : undefined,
  );
  const configuration: Configuration =
    project?.framework.feedback === "manual"
      ? {
          status: "manual",
          detail:
            "This framework uses manual bridge setup. Region selection is available.",
        }
      : await inspectBridge(project?.root ?? folder.uri.fsPath, bridge);
  const plan = configuration.plan;
  if (!plan) {
    const manual = ui("Manual setup");
    if (
      (await vscode.window.showInformationMessage(
        ui(configuration.detail),
        manual,
      )) === manual
    ) {
      void vscode.env.openExternal(
        vscode.Uri.parse(
          "https://github.com/ozgunerbudak/Lumorca-Live-Preview/blob/codex/lumorca-v0.1.0/README.md#opt-in-to-element-selection",
        ),
      );
    }
    return;
  }

  const paths = [plan.root, folder.uri.fsPath].flatMap((path) =>
    ["index.html", "lumorca-feedback.js"].map((name) => join(path, name)),
  );
  const allowed = () =>
    vscode.workspace.isTrusted &&
    !vscode.workspace.textDocuments.some(
      (document) =>
        document.isDirty &&
        document.uri.scheme === "file" &&
        paths.some((path) => {
          const normalize = (value: string) =>
            process.platform === "win32" ? value.toLowerCase() : value;
          return normalize(path) === normalize(document.uri.fsPath);
        }),
    );
  if (!allowed())
    throw new Error(
      ui("Save the proposed files before reviewing visual feedback setup."),
    );

  const choice = await vscode.window.showQuickPick(
    [
      {
        label:
          plan.operation === "install"
            ? ui("Review bridge setup")
            : ui("Review removal of the managed HTML block"),
        description:
          plan.operation === "remove"
            ? ui("Keep the bridge file and all other HTML")
            : ui("Update index.html and use a local bridge"),
      },
    ],
    { placeHolder: ui(configuration.detail) },
  );
  if (!choice) return;

  const documents = new Map<string, string>();
  const scheme = "lumorca-config-review";
  const provider = vscode.workspace.registerTextDocumentContentProvider(
    scheme,
    {
      provideTextDocumentContent: (uri) => documents.get(uri.toString()) ?? "",
    },
  );
  try {
    const compare = async (filename: string, before: string, after: string) => {
      const key = randomUUID();
      const a = vscode.Uri.from({
        scheme,
        path: `/before/${filename}`,
        query: key,
      });
      const b = vscode.Uri.from({
        scheme,
        path: `/proposed/${filename}`,
        query: key,
      });
      documents.set(a.toString(), before);
      documents.set(b.toString(), after);
      await vscode.commands.executeCommand(
        "vscode.diff",
        a,
        b,
        ui("Lumorca setup · {0}", filename),
      );
    };
    if (plan.operation === "install" && plan.existing === undefined)
      await compare("lumorca-feedback.js", "", plan.asset);
    await compare("index.html", plan.html, plan.updated);
    const approve =
      plan.operation === "install"
        ? ui("Apply setup")
        : ui("Remove managed block");
    const description =
      plan.operation === "install"
        ? ui(
            "Review the proposed changes for {0} before applying visual feedback setup.",
            folder.name,
          )
        : ui(
            "Remove only the reviewed HTML block in {0}. The bridge file will be kept.",
            folder.name,
          );
    if (
      (await vscode.window.showInformationMessage(description, approve)) !==
      approve
    )
      return;
    await applyBridge(plan, allowed);
    void vscode.window.showInformationMessage(
      plan.operation === "install"
        ? ui(
            "Visual feedback configured. Refresh the preview and enable element selection.",
          )
        : ui(
            "Managed visual feedback removed. Region selection remains available.",
          ),
    );
  } finally {
    provider.dispose();
  }
}
