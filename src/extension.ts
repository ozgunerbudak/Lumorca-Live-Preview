import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { copyFile } from "node:fs/promises";
import * as vscode from "vscode";
import { relative } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import {
  action,
  boundedInteger,
  DebouncedReload,
  detectProject,
  localUrl,
  relevantFile,
} from "./project";
import { assertAvailable, PortInUseError, probe, startStatic } from "./server";
import { configureVisual } from "./configure-visual";
import { copyVisualRequest, visualCopy } from "./visual-clipboard";
import { render, type FrameState } from "./view";

type Target =
  | { kind: "static"; folder: vscode.WorkspaceFolder }
  | { kind: "vite"; folder: vscode.WorkspaceFolder }
  | {
      kind: "existing";
      url: URL;
      folder?: vscode.WorkspaceFolder;
      nativeHmr: boolean;
    };

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
let manager: PreviewManager | undefined;

export function activate(context: vscode.ExtensionContext) {
  manager = new PreviewManager(context.extensionUri);
  const current = manager;
  context.subscriptions.push(
    current,
    vscode.commands.registerCommand("lumorca.open", () =>
      current.run(() => current.open()),
    ),
    vscode.commands.registerCommand("lumorca.refresh", () =>
      current.run(() => current.refresh()),
    ),
    vscode.commands.registerCommand("lumorca.configureVisualFeedback", () =>
      current.run(() => configureVisual(context.extensionUri)),
    ),
    vscode.commands.registerCommand("lumorca.exportBridge", () =>
      current.run(() => current.exportBridge()),
    ),
    vscode.commands.registerCommand("lumorca.restart", () =>
      current.run(() => current.restart()),
    ),
  );
}

export function deactivate() {
  manager?.dispose();
  manager = undefined;
}

class PreviewManager {
  private readonly output = vscode.window.createOutputChannel(
    "Lumorca Live Preview",
  );
  private session?: PreviewSession;
  private busy = false;

  constructor(private readonly extension: vscode.Uri) {}

  async run(operation: () => unknown) {
    if (this.busy) return;
    this.busy = true;
    try {
      if (!vscode.workspace.isTrusted)
        throw new Error("Trust this workspace before using Live Preview.");
      if (vscode.env.remoteName)
        throw new Error(
          "Open a local workspace in desktop VS Code to use Live Preview.",
        );
      await operation();
    } catch (error) {
      const detail = errorText(error);
      this.output.appendLine(detail);
      await vscode.window.showErrorMessage(`Lumorca: ${detail}`);
    } finally {
      this.busy = false;
    }
  }

  async exportBridge() {
    const parent = vscode.workspace.workspaceFolders?.[0]?.uri;
    const target = await vscode.window.showSaveDialog({
      title: "Save the development-only Lumorca bridge",
      defaultUri: parent && vscode.Uri.joinPath(parent, "lumorca-bridge.js"),
      filters: { JavaScript: ["js"] },
    });
    if (!target) return;
    if (target.scheme !== "file")
      throw new Error("Choose a local file for the bridge.");
    try {
      await copyFile(
        vscode.Uri.joinPath(this.extension, "media", "bridge.js").fsPath,
        target.fsPath,
        constants.COPYFILE_EXCL,
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST")
        throw new Error(
          "That file already exists. Choose a new filename for the bridge.",
        );
      throw error;
    }
    void vscode.window.showInformationMessage(
      "Lumorca bridge saved. Reference it from your development page to opt in.",
    );
  }

  async open() {
    const folders = (vscode.workspace.workspaceFolders ?? []).filter(
      (item) => item.uri.scheme === "file",
    );
    const active = vscode.window.activeTextEditor?.document.uri;
    let folder = active
      ? vscode.workspace.getWorkspaceFolder(active)
      : undefined;
    if (!folder && folders.length > 1) {
      const selected = await vscode.window.showQuickPick(
        folders.map((item) => ({
          label: item.name,
          description: item.uri.fsPath,
          item,
        })),
        {
          placeHolder: "Select the project folder",
        },
      );
      if (!selected) return;
      folder = selected.item;
    }
    folder ??= folders[0];

    let detected: Awaited<ReturnType<typeof detectProject>> = "unknown";
    if (folder) {
      try {
        detected = await detectProject(folder.uri.fsPath);
      } catch (error) {
        this.output.appendLine(`Detection failed: ${errorText(error)}`);
      }
    }
    const choices: { label: string; source: Target["kind"] }[] = [];
    if (detected === "static")
      choices.push({ label: "Serve workspace index.html", source: "static" });
    if (detected === "vite")
      choices.push({
        label: "Start the workspace Vite server",
        source: "vite",
      });
    choices.push({
      label: "Connect to a running local server",
      source: "existing",
    });
    const picked = await vscode.window.showQuickPick(choices, {
      placeHolder: "Select a preview source",
    });
    if (!picked) return;

    let target: Target;
    if (picked.source === "existing") {
      const value = await vscode.window.showInputBox({
        prompt: "Enter the local page URL",
        placeHolder: "http://127.0.0.1:5173/",
        validateInput(value) {
          try {
            localUrl(value);
            return undefined;
          } catch {
            return "Enter an HTTP(S) loopback URL without credentials.";
          }
        },
      });
      if (!value) return;
      target = {
        kind: "existing",
        url: localUrl(value),
        folder,
        nativeHmr: detected === "vite",
      };
    } else {
      if (!folder) throw new Error("Open the project folder first.");
      target = { kind: picked.source, folder };
    }
    const prepared = await this.prepare(target);
    if (!prepared) return;
    this.session?.dispose();
    try {
      await this.start(target, prepared);
    } catch (error) {
      prepared.dispose();
      throw error;
    }
  }

  refresh() {
    if (!this.session || this.session.closed) {
      throw new Error("Open a Live Preview first.");
    }
    return this.session.check(true);
  }

  async restart() {
    const session = this.session;
    if (!session || session.closed)
      throw new Error("Open a Live Preview first.");
    if (session.target.kind === "existing") return session.check(true);
    const { target } = session;
    const port = target.kind === "vite" ? this.port() : undefined;
    if (
      port !== undefined &&
      target.kind === "vite" &&
      !(await this.approve(target, port))
    )
      return;
    session.dispose();
    const prepared = await this.prepare(target, port, true);
    if (prepared) {
      try {
        await this.start(target, prepared);
      } catch (error) {
        prepared.dispose();
        throw error;
      }
    }
  }

  private port() {
    return boundedInteger(
      vscode.workspace.getConfiguration("lumorca").get("port", 5173),
      1024,
      65535,
    );
  }

  private async approve(
    target: Extract<Target, { kind: "vite" }>,
    port: number,
  ) {
    const selected = await vscode.window.showWarningMessage(
      `Run npm run dev in ${target.folder.name}? This executes workspace code with your permissions.`,
      {
        modal: true,
        detail: `${target.folder.uri.fsPath}\n\n${this.command(port)}`,
      },
      "Run npm script",
    );
    return selected === "Run npm script";
  }

  private command(port: number) {
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    return `${npm} run dev -- --host 127.0.0.1 --port ${port} --strictPort`;
  }

  private async prepare(target: Target, port?: number, approved = false) {
    if (target.kind === "existing") return { url: target.url, dispose() {} };
    if (target.kind === "static") return startStatic(target.folder.uri.fsPath);
    port ??= this.port();
    const deadline = Date.now() + (approved ? 2500 : 0);
    for (;;) {
      try {
        await assertAvailable(port);
        break;
      } catch (error) {
        if (!(error instanceof PortInUseError) || Date.now() >= deadline)
          throw error;
        await wait(100);
      }
    }
    if (!approved && !(await this.approve(target, port))) return;
    await assertAvailable(port);
    const terminal = vscode.window.createTerminal({
      name: "Lumorca Vite",
      cwd: target.folder.uri,
    });
    let closed = false;
    const watcher = vscode.window.onDidCloseTerminal((item) => {
      if (item === terminal) closed = true;
    });
    try {
      terminal.show(true);
      const shellDeadline = Date.now() + 5000;
      while (
        !terminal.shellIntegration &&
        !closed &&
        Date.now() < shellDeadline
      ) {
        await wait(100);
      }
      if (!terminal.shellIntegration || closed) {
        throw new Error(
          "The terminal shell integration is unavailable. Use a supported shell or start the server yourself and connect.",
        );
      }
      await assertAvailable(port);
      const execution = terminal.shellIntegration.executeCommand(
        this.command(port),
      );
      const ended = vscode.window.onDidEndTerminalShellExecution((event) => {
        if (event.execution === execution) {
          closed = true;
          this.output.appendLine(
            `Vite command exited with code ${event.exitCode ?? "unknown"}.`,
          );
        }
      });
      return {
        url: localUrl(`http://127.0.0.1:${port}/`),
        exited: () => closed,
        dispose() {
          ended.dispose();
          watcher.dispose();
          terminal.dispose();
        },
      };
    } catch (error) {
      watcher.dispose();
      terminal.dispose();
      throw error;
    }
  }

  private async start(target: Target, server: OwnedServer) {
    const session = new PreviewSession(
      this.extension,
      target,
      server,
      this.output,
    );
    this.session = session;
    await session.connect();
  }

  dispose() {
    this.session?.dispose();
    this.output.dispose();
  }
}

interface OwnedServer {
  url: URL;
  exited?(): boolean;
  dispose(): void;
}

export class PreviewSession {
  private readonly panel: vscode.WebviewPanel;
  private readonly subscriptions: vscode.Disposable[] = [];
  private readonly abort = new AbortController();
  private readonly nonce = randomBytes(24).toString("base64");
  private readonly debounce = new DebouncedReload();
  private health?: ReturnType<typeof setInterval>;
  private status: FrameState = "loading";
  private detail = "Connecting to local server…";
  private checking?: Promise<void>;
  private reloadPending = false;
  private lastError = "";
  private lastCopy = 0;
  closed = false;

  constructor(
    extension: vscode.Uri,
    readonly target: Target,
    private readonly server: OwnedServer,
    private readonly output: vscode.OutputChannel,
  ) {
    this.panel = vscode.window.createWebviewPanel(
      "lumorca.preview",
      "Lumorca Live Preview",
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(extension, "media")],
      },
    );
    this.subscriptions.push(
      this.panel.onDidDispose(() => this.dispose()),
      this.panel.webview.onDidReceiveMessage(async (message: unknown) => {
        const copy = visualCopy(message, this.nonce);
        if (
          copy &&
          copy.requestId > this.lastCopy &&
          !this.closed &&
          vscode.workspace.isTrusted
        ) {
          this.lastCopy = copy.requestId;
          const ok = await copyVisualRequest(
            (text) => vscode.env.clipboard.writeText(text),
            copy.markdown,
          );
          if (!this.closed) {
            void this.panel.webview.postMessage({
              kind: "visual-copy",
              nonce: this.nonce,
              requestId: copy.requestId,
              ok,
            });
          }
          return;
        }
        const command = action(message);
        if (command === "ready") this.send();
        if (command === "refresh") await this.check(true);
        if (command === "external") {
          try {
            if (
              !(await vscode.env.openExternal(
                vscode.Uri.parse(this.server.url.href),
              ))
            ) {
              throw new Error("The browser could not be opened.");
            }
          } catch (error) {
            void vscode.window.showErrorMessage(`Lumorca: ${errorText(error)}`);
          }
        }
      }),
    );
    this.panel.webview.html = render(
      this.panel.webview,
      extension,
      server.url,
      this.nonce,
    );
    if (target.folder) {
      const folder = target.folder.uri;
      const watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(folder, "**/*"),
      );
      const changed = (uri: vscode.Uri) => {
        const config = vscode.workspace.getConfiguration("lumorca", folder);
        if (
          (target.kind === "vite" ||
            (target.kind === "existing" && target.nativeHmr)) &&
          !config.get("viteReload", false)
        )
          return;
        if (!relevantFile(relative(folder.fsPath, uri.fsPath))) return;
        try {
          const delay = boundedInteger(
            config.get("reloadDelay", 350),
            50,
            5000,
          );
          this.debounce.schedule(delay, () => void this.check(true));
        } catch (error) {
          this.output.appendLine(errorText(error));
        }
      };
      this.subscriptions.push(
        watcher,
        watcher.onDidChange(changed),
        watcher.onDidCreate(changed),
        watcher.onDidDelete(changed),
      );
    }
  }

  async connect() {
    const deadline = Date.now() + (this.target.kind === "vite" ? 20_000 : 0);
    do {
      await this.check(false, Date.now() < deadline);
      if (this.closed || this.status !== "loading") break;
      try {
        await wait(400, undefined, { signal: this.abort.signal });
      } catch {
        return;
      }
    } while (!this.closed);
    if (!this.closed)
      this.health = setInterval(() => void this.check(false), 5000);
  }

  check(reload: boolean, starting = false): Promise<void> {
    if (this.closed) return Promise.resolve();
    this.reloadPending ||= reload;
    this.checking ??= this.probe(starting).finally(() => {
      this.checking = undefined;
    });
    return this.checking;
  }

  private async probe(starting: boolean) {
    const previous = this.status;
    try {
      if (this.server.exited?.())
        throw new Error(
          "The Vite command or terminal stopped. Check its output and restart the preview.",
        );
      await probe(this.server.url, this.abort.signal);
      this.status = "ready";
      this.detail = "";
      this.lastError = "";
    } catch (error) {
      if (this.closed || (starting && !this.server.exited?.())) return;
      const detail = errorText(error);
      const state =
        previous === "ready" || previous === "disconnected"
          ? "disconnected"
          : "error";
      if (detail !== this.lastError)
        this.output.appendLine(`Preview connection: ${detail}`);
      this.lastError = detail;
      this.status = state;
      this.detail = `${state === "disconnected" ? "Disconnected" : "Connection error"}: ${detail} Check the local server and use Refresh to retry.`;
    }
    if (!this.closed && (previous !== this.status || this.reloadPending)) {
      this.send(
        this.reloadPending ||
          previous === "disconnected" ||
          previous === "error",
      );
    }
    this.reloadPending = false;
  }

  private send(reload = false) {
    void this.panel.webview.postMessage({
      kind: "state",
      nonce: this.nonce,
      state: this.status,
      detail: this.detail,
      url: this.server.url.href,
      reload,
    });
  }

  dispose() {
    if (this.closed) return;
    this.closed = true;
    this.abort.abort();
    clearInterval(this.health);
    this.debounce.dispose();
    for (const item of this.subscriptions) item.dispose();
    this.server.dispose();
    this.panel.dispose();
  }
}
