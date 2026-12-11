import * as vscode from "vscode";

export type FrameState = "loading" | "ready" | "disconnected" | "error";

export function render(
  webview: vscode.Webview,
  extension: vscode.Uri,
  url: URL,
  nonce: string,
): string {
  const asset = (name: string) =>
    webview.asWebviewUri(vscode.Uri.joinPath(extension, "media", name));
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'; frame-src ${url.origin}; base-uri 'none'; form-action 'none'">
  <link rel="stylesheet" href="${asset("preview.css")}">
  <title>Lumorca Live Preview</title>
</head>
<body>
  <header aria-label="Preview controls">
    <button id="refresh" type="button">Refresh</button>
    <button id="external" type="button">Open in Browser</button>
    <label>Viewport <select id="mode">
      <option value="desktop">Desktop</option>
      <option value="tablet">Tablet</option>
      <option value="mobile">Mobile</option>
      <option value="custom">Custom</option>
    </select></label>
    <label id="orientation"><input type="checkbox" id="landscape"> Landscape</label>
    <div id="custom" hidden>
      <label>Width <input type="number" id="width" min="200" max="3840" value="800"></label>
      <label>Height <input type="number" id="height" min="200" max="3840" value="600"></label>
    </div>
    <label><input type="checkbox" id="fit" checked> Fit to panel</label>
    <output id="dimensions" aria-live="polite"></output>
  </header>
  <p id="status" role="status">Connecting…</p>
  <main id="stage">
    <div id="frame-box" hidden>
      <iframe id="preview" title="Local application preview" sandbox="allow-scripts allow-same-origin allow-forms" referrerpolicy="no-referrer"></iframe>
    </div>
  </main>
  <script nonce="${nonce}" src="${asset("preview.js")}"></script>
</body>
</html>`;
}
