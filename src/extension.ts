import { ui } from "./locale";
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
  localUrl,
  previewAddress,
  relevantFile,
} from "./project";
import { assertAvailable, PortInUseError, probe, startStatic } from "./server";
import { discoverProject, reportedAddress, type Project } from "./frameworks";
import type { PreviewProvider } from "./preview-provider";
import { configureVisual } from "./configure-visual";
import { copyVisualRequest, visualCopy } from "./visual-clipboard";
import { render, type FrameState } from "./view";

type Target =
  | { kind: "static"; folder: vscode.WorkspaceFolder }
  | { kind: "managed"; folder: vscode.WorkspaceFolder; project: Project }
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
  manager = new PreviewManager(context.extensionUri, context.workspaceState);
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

  constructor(
    private readonly extension: vscode.Uri,
    private readonly preferences: vscode.Memento,
  ) {}

  async run(operation: () => unknown) {
    if (this.busy) return;
    this.busy = true;
    try {
      if (!vscode.workspace.isTrusted)
        throw new Error(ui("Trust this workspace before using Live Preview."));
      if (vscode.env.remoteName)
        throw new Error(
          ui("Open a local workspace in desktop VS Code to use Live Preview."),
        );
      await operation();
    } catch (error) {
      const detail = errorText(error);
      this.output.appendLine(detail);
      await vscode.window.showErrorMessage(`Lumorca: ${ui(detail)}`);
    } finally {
      this.busy = false;
    }
  }

  async exportBridge() {
    const parent = vscode.workspace.workspaceFolders?.[0]?.uri;
    const target = await vscode.window.showSaveDialog({
      title: ui("Save the development-only Lumorca bridge"),
      defaultUri: parent && vscode.Uri.joinPath(parent, "lumorca-bridge.js"),
      filters: { JavaScript: ["js"] },
    });
    if (!target) return;
    if (target.scheme !== "file")
      throw new Error(ui("Choose a local file for the bridge."));
    try {
      await copyFile(
        vscode.Uri.joinPath(this.extension, "media", "bridge.js").fsPath,
        target.fsPath,
        constants.COPYFILE_EXCL,
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST")
        throw new Error(
          ui("That file already exists. Choose a new filename for the bridge."),
        );
      throw error;
    }
    void vscode.window.showInformationMessage(
      ui(
        "Lumorca bridge saved. Reference it from your development page to opt in.",
      ),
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
          placeHolder: ui("Select the project folder"),
        },
      );
      if (!selected) return;
      folder = selected.item;
    }
    folder ??= folders[0];

    let project: Project | undefined;
    if (folder) {
      try {
        project = await discoverProject(
          folder.uri.fsPath,
          active?.scheme === "file" ? active.fsPath : undefined,
        );
      } catch (error) {
        this.output.appendLine(`Detection failed: ${errorText(error)}`);
      }
    }
    if (project && folder && project.root !== folder.uri.fsPath) {
      folder = {
        ...folder,
        uri: vscode.Uri.file(project.root),
        name: vscode.workspace.asRelativePath(project.root),
      };
    }
    const key = folder && `preview:${folder.uri.toString()}`;
    const history =
      key && this.preferences.get<{ address?: string; port?: number }>(key);
    const choices: (vscode.QuickPickItem & {
      source: Target["kind"];
      url?: URL;
    })[] = [];
    if (project?.framework.feedback === "static")
      choices.push({
        label: ui("Serve workspace index.html"),
        source: "static",
      });
    const addresses = new Map<string, URL>();
    if (history && history.address) {
      try {
        const url = localUrl(history.address);
        addresses.set(url.href, url);
      } catch {
        /* Ignore obsolete preferences. */
      }
    }
    for (const url of project?.candidates ?? []) addresses.set(url.href, url);
    for (const url of addresses.values()) {
      choices.push({
        label: url.href,
        description: ui("Use this local server if it is running"),
        source: "existing",
        url,
      });
    }
    if (project?.framework.launch && project.tooling === "ready")
      choices.push({
        label: ui("Start {0}", project.framework.id),
        source: "managed",
      });
    choices.push({
      label: ui("Enter a local server address"),
      source: "existing",
    });
    const picked = await vscode.window.showQuickPick(choices, {
      placeHolder:
        project && project.tooling !== "ready"
          ? ui(
              "{0}: install the required development tools or use an existing server.",
              project.framework.id,
            )
          : ui("Select a preview source"),
    });
    if (!picked) return;
    let target: Target;
    if (picked.source === "existing") {
      const value =
        picked.url?.href ??
        (await vscode.window.showInputBox({
          prompt: ui("Enter the local page URL"),
          placeHolder: "http://localhost:3000/",
          validateInput(value) {
            try {
              localUrl(value);
              return undefined;
            } catch {
              return ui("Enter an HTTP(S) loopback URL without credentials.");
            }
          },
        }));
      if (!value) return;
      target = {
        kind: "existing",
        url: localUrl(value),
        folder,
        nativeHmr: project?.framework.hotReload ?? false,
      };
    } else {
      if (!folder || !project)
        throw new Error(ui("Open the project folder first."));
      target =
        picked.source === "static"
          ? { kind: "static", folder }
          : { kind: "managed", folder, project };
    }
    const prepared = await this.prepare(
      target,
      (history && history.port) || undefined,
    );
    if (!prepared) return;
    this.session?.dispose();
    try {
      await this.start(target, prepared);
      if (key && this.session?.ready) {
        const address = new URL(prepared.url);
        address.search = "";
        address.hash = "";
        await this.preferences.update(key, {
          address: target.kind === "existing" ? address.href : undefined,
          port:
            target.kind === "managed" &&
            target.project.framework.feedback === "vite"
              ? Number(address.port)
              : undefined,
        });
      }
    } catch (error) {
      prepared.dispose();
      throw error;
    }
  }

  refresh() {
    if (!this.session || this.session.closed) {
      throw new Error(ui("Open a Live Preview first."));
    }
    return this.session.check(true);
  }

  async restart() {
    const session = this.session;
    if (!session || session.closed)
      throw new Error(ui("Open a Live Preview first."));
    if (session.target.kind === "existing") return session.check(true);
    const { target } = session;
    const port =
      target.kind === "managed" && target.project.framework.feedback === "vite"
        ? this.port()
        : undefined;
    if (target.kind === "managed" && !(await this.approve(target, port)))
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
    target: Extract<Target, { kind: "managed" }>,
    port?: number,
  ) {
    const command = target.project.framework.launch?.(port ?? 0);
    if (!command) return false;
    const run = ui("Start development server");
    return (
      (await vscode.window.showWarningMessage(
        ui(
          "Start {0}? This executes workspace code with your permissions.",
          target.project.framework.id,
        ),
        { modal: true, detail: `${target.folder.uri.fsPath}\n\n${command}` },
        run,
      )) === run
    );
  }

  private async prepare(
    target: Target,
    port?: number,
    approved = false,
  ): Promise<OwnedServer | undefined> {
    if (target.kind === "existing") return { url: target.url, dispose() {} };
    if (target.kind === "static") return startStatic(target.folder.uri.fsPath);
    const framework = target.project.framework;
    const fixed =
      framework.feedback === "vite" ? port || this.port() : undefined;
    const command = framework.launch?.(fixed ?? 0);
    if (
      !command ||
      (!approved && !(await this.approve(target, fixed))) ||
      !vscode.workspace.isTrusted
    )
      return;
    if (fixed) {
      const deadline = Date.now() + (approved ? 2500 : 0);
      for (;;) {
        try {
          await assertAvailable(fixed);
          break;
        } catch (error) {
          if (!(error instanceof PortInUseError) || Date.now() >= deadline)
            throw error;
          await wait(100);
        }
      }
    }
    const terminal = vscode.window.createTerminal({
      name: `Lumorca · ${framework.id}`,
      cwd: target.folder.uri,
    });
    let closed = false;
    let notifyClosed: (() => void) | undefined;
    const markClosed = () => {
      closed = true;
      notifyClosed?.();
    };
    const watcher = vscode.window.onDidCloseTerminal((item) => {
      if (item === terminal) markClosed();
    });
    let ended: vscode.Disposable | undefined;
    const dispose = () => {
      ended?.dispose();
      watcher.dispose();
      terminal.dispose();
    };
    try {
      terminal.show(true);
      const deadline = Date.now() + 5000;
      while (!terminal.shellIntegration && !closed && Date.now() < deadline)
        await wait(100);
      if (!terminal.shellIntegration || closed)
        throw new Error(
          ui(
            "Terminal shell integration is unavailable. Start the server manually and connect.",
          ),
        );
      const execution = terminal.shellIntegration.executeCommand(command);
      ended = vscode.window.onDidEndTerminalShellExecution((event) => {
        if (event.execution === execution) markClosed();
      });
      const url = fixed
        ? localUrl(`http://127.0.0.1:${fixed}/`)
        : await new Promise<URL>((resolve, reject) => {
            const timeout = setTimeout(
              () =>
                reject(
                  new Error(
                    ui(
                      "The development server did not report a local address. Check its terminal output.",
                    ),
                  ),
                ),
              30_000,
            );
            notifyClosed = () =>
              reject(
                new Error(
                  ui(
                    "The development command stopped before reporting a local address.",
                  ),
                ),
              );
            void (async () => {
              let buffer = "";
              for await (const chunk of execution.read()) {
                buffer = (buffer + chunk).slice(-16000);
                const lines = buffer.split(/[\r\n]/);
                buffer = lines.pop() ?? "";
                for (const line of lines) {
                  const result = reportedAddress(line, framework);
                  if (result) return result;
                }
              }
              throw new Error(
                ui(
                  "The development command stopped before reporting a local address.",
                ),
              );
            })()
              .then(resolve, reject)
              .finally(() => clearTimeout(timeout));
            const prior = notifyClosed;
            notifyClosed = () => {
              clearTimeout(timeout);
              prior();
            };
          });
      return { url, exited: () => closed, dispose };
    } catch (error) {
      dispose();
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

export class PreviewSession implements PreviewProvider<vscode.WebviewPanel> {
  readonly kind = "web" as const;
  readonly capabilities = {
    interaction: true,
    regionSelection: true,
    elementSelection: "cooperative",
    sourceProvenance: "unavailable",
  } as const;
  get surface() {
    return this.panel;
  }
  get ready() {
    return this.status === "ready";
  }
  private readonly panel: vscode.WebviewPanel;
  private readonly subscriptions: vscode.Disposable[] = [];
  private readonly abort = new AbortController();
  private nonce = randomBytes(24).toString("base64");
  private readonly debounce = new DebouncedReload();
  private health?: ReturnType<typeof setInterval>;
  private status: FrameState = "loading";
  private detail = ui("Connecting to local server…");
  private checking?: Promise<void>;
  private reloadPending = false;
  private lastError = "";
  private lastCopy = 0;
  private currentUrl: URL;
  private requestedUrl: URL;
  private frameOrigin: string;
  closed = false;

  constructor(
    private readonly extension: vscode.Uri,
    readonly target: Target,
    private readonly server: OwnedServer,
    private readonly output: vscode.OutputChannel,
  ) {
    this.currentUrl = this.requestedUrl = server.url;
    this.frameOrigin = server.url.origin;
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
        if (
          message &&
          typeof message === "object" &&
          "action" in message &&
          message.action === "navigate" &&
          "nonce" in message &&
          message.nonce === this.nonce &&
          "value" in message &&
          typeof message.value === "string" &&
          message.value.length <= 2048 &&
          vscode.workspace.isTrusted
        ) {
          try {
            const url = previewAddress(message.value, this.currentUrl);
            await this.checking;
            if (this.closed) return;
            this.requestedUrl = url;
            await this.check(true);
          } catch (error) {
            void vscode.window.showErrorMessage(ui(errorText(error)));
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
                vscode.Uri.parse(this.currentUrl.href),
              ))
            ) {
              throw new Error(ui("The browser could not be opened."));
            }
          } catch (error) {
            void vscode.window.showErrorMessage(
              `Lumorca: ${ui(errorText(error))}`,
            );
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
          ((target.kind === "managed" && target.project.framework.hotReload) ||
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
    const deadline = Date.now() + (this.target.kind === "managed" ? 20_000 : 0);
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
      this.health = setInterval(() => void this.check(false), 15000);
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
          "The development command or terminal stopped. Check its output and restart the preview.",
        );
      this.currentUrl = await probe(this.requestedUrl, this.abort.signal);
      this.requestedUrl = this.currentUrl;
      if (this.frameOrigin !== this.currentUrl.origin && !this.closed) {
        this.frameOrigin = this.currentUrl.origin;
        this.nonce = randomBytes(24).toString("base64");
        this.lastCopy = 0;
        this.panel.webview.html = render(
          this.panel.webview,
          this.extension,
          this.currentUrl,
          this.nonce,
        );
      }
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
      this.detail = `${ui(state === "disconnected" ? "Disconnected" : "Connection error")}: ${ui(detail)} ${ui("Check the local server and use Refresh to retry.")}`;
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
      url: this.currentUrl.href,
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
