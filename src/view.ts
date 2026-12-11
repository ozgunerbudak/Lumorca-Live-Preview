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
    <button id="feedback-toggle" type="button" aria-expanded="false" aria-controls="feedback">Visual feedback</button>
    <output id="dimensions" aria-live="polite"></output>
  </header>
  <p id="status" role="status">Connecting…</p>
  <div id="workspace">
  <main id="stage">
    <div id="frame-box" hidden>
      <iframe id="preview" title="Local application preview" sandbox="allow-scripts allow-same-origin allow-forms" referrerpolicy="no-referrer"></iframe>
      <div id="markers" aria-hidden="true"></div>
      <div id="region-surface" aria-hidden="true" hidden></div>
    </div>
  </main>
  <aside id="feedback" aria-label="Visual feedback" hidden>
    <label>Request <select id="draft"></select></label>
    <button id="new-draft" type="button">New request</button>
    <button id="delete-draft" type="button">Delete request</button>
    <label>Request title <input id="draft-title" type="text" maxlength="100"></label>
    <fieldset id="selection-controls">
      <legend>Preview interaction</legend>
      <label>Mode <select id="selection-mode" disabled>
        <option value="interact">Interact</option>
        <option value="region">Select region</option>
        <option value="element" disabled>Select element</option>
      </select></label>
      <button id="enable-bridge" type="button" disabled>Enable element selection</button>
      <p id="bridge-help">Element mode uses a bridge you install in the previewed app. Run Lumorca: Configure Visual Feedback for guided setup. Only selected geometry and limited metadata are collected.</p>
      <p id="feedback-status" role="status"></p>
    </fieldset>
    <form id="region-editor" hidden>
      <fieldset>
        <legend>Region in viewport CSS pixels</legend>
        <label>X <input id="region-x" type="number" min="0" step="1" required></label>
        <label>Y <input id="region-y" type="number" min="0" step="1" required></label>
        <label>Width <input id="region-width" type="number" min="1" step="1" required></label>
        <label>Height <input id="region-height" type="number" min="1" step="1" required></label>
        <button id="save-region" type="submit">Add region</button>
        <button id="cancel-region" type="button" hidden>Cancel edit</button>
      </fieldset>
    </form>
    <ol id="selections" aria-label="Selections"></ol>
    <button id="clear-selections" type="button">Clear selections</button>
    <button id="review-button" type="button">Review request</button>
    <section id="review" aria-labelledby="review-title" hidden>
      <h2 id="review-title">Review Markdown request</h2>
      <p>Check the instructions and context before copying. Your system may retain or sync clipboard content.</p>
      <label>Markdown <textarea id="review-text" readonly rows="11"></textarea></label>
      <button id="copy-request" type="button">Copy Markdown</button>
      <button id="close-review" type="button">Back to draft</button>
      <p id="copy-status" role="status"></p>
    </section>
  </aside>
  </div>
  <script nonce="${nonce}" src="${asset("visual-model.js")}"></script>
  <script nonce="${nonce}" src="${asset("feedback.js")}"></script>
  <script nonce="${nonce}" src="${asset("preview.js")}"></script>
</body>
</html>`;
}
