import { language as currentLanguage } from "./locale";
import { messages, translate, type Language } from "./i18n";
import * as vscode from "vscode";

export type FrameState = "loading" | "ready" | "disconnected" | "error";

export function render(
  webview: vscode.Webview,
  extension: vscode.Uri,
  url: URL,
  nonce: string,
  language: Language = currentLanguage(),
): string {
  const asset = (name: string) =>
    webview.asWebviewUri(vscode.Uri.joinPath(extension, "media", name));
  const t = (key: string) =>
    translate(language, key).replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char]!,
    );
  const locale = JSON.stringify({
    language,
    messages: messages[language],
  }).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="${language}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'; frame-src ${url.origin}; base-uri 'none'; form-action 'none'">
  <link rel="stylesheet" href="${asset("preview.css")}">
  <title>Lumorca Live Preview</title>
</head>
<body>
  <header aria-label="${t("Preview controls")}">
    <form id="navigation" aria-label="${t("Navigation")}">
      <input id="address" type="text" inputmode="url" aria-label="${t("Local address")}" placeholder="http://localhost:3000/" spellcheck="false" maxlength="2048" required>
      <button type="submit" title="${t("Go to address")}">${t("Go")}</button>
    </form>
    <button id="refresh" title="${t("Reload the preview")}" type="button"><span aria-hidden="true">⟳</span> ${t("Refresh")}</button>
    <button id="external" title="${t("Open in Browser")}" type="button"><span aria-hidden="true">↗</span> ${t("Open in Browser")}</button>
    <label>${t("Viewport")} <select id="mode">
      <option value="desktop">${t("Desktop")}</option>
      <option value="tablet">${t("Tablet")}</option>
      <option value="mobile">${t("Mobile")}</option>
      <option value="custom">${t("Custom")}</option>
    </select></label>
    <label id="orientation"><input type="checkbox" id="landscape"> ${t("Landscape")}</label>
    <div id="custom" hidden>
      <label>${t("Width")} <input type="number" id="width" min="200" max="3840" value="800"></label>
      <label>${t("Height")} <input type="number" id="height" min="200" max="3840" value="600"></label>
    </div>
    <label><input type="checkbox" id="fit" checked> ${t("Fit to panel")}</label>
    <button id="feedback-toggle" type="button" aria-expanded="false" aria-controls="feedback">${t("Visual feedback")}</button>
    <output id="dimensions" aria-live="polite"></output>
    <output id="scale" aria-label="${t("Preview scale")}"></output>
  </header>
  <p id="status" role="status">${t("Connecting…")}</p>
  <div id="workspace">
  <main id="stage">
    <div id="frame-box" hidden>
      <iframe id="preview" title="${t("Local application preview")}" sandbox="allow-scripts allow-same-origin allow-forms" referrerpolicy="no-referrer"></iframe>
      <div id="markers" aria-hidden="true"></div>
      <div id="region-surface" aria-hidden="true" hidden></div>
    </div>
  </main>
  <aside id="feedback" aria-label="${t("Visual feedback")}" hidden>
    <div class="drawer-heading">
      <strong>${t("Visual feedback")}</strong>
      <label>${t("Drawer height")} <input id="drawer-size" type="range" min="18" max="65" value="32"></label>
    </div>
    <label>${t("Request")} <select id="draft"></select></label>
    <button id="new-draft" type="button">${t("New request")}</button>
    <button id="delete-draft" type="button">${t("Delete request")}</button>
    <label>${t("Request title")} <input id="draft-title" type="text" maxlength="100"></label>
    <fieldset id="selection-controls">
      <legend>${t("Preview interaction")}</legend>
      <label>${t("Mode")} <select id="selection-mode" disabled>
        <option value="interact">${t("Interact")}</option>
        <option value="region">${t("Select region")}</option>
        <option value="element" disabled>${t("Select element")}</option>
      </select></label>
      <button id="enable-bridge" type="button" disabled>${t("Enable element selection")}</button>
      <p id="bridge-help" class="hint">${t("Element mode uses a bridge you install in the previewed app. Run Lumorca: Configure Visual Feedback for guided setup. Only selected geometry and limited metadata are collected.")}</p>
      <p id="feedback-status" role="status"></p>
    </fieldset>
    <form id="region-editor" hidden>
      <fieldset>
        <legend>${t("Region in viewport CSS pixels")}</legend>
        <label>X <input id="region-x" type="number" min="0" step="1" required></label>
        <label>Y <input id="region-y" type="number" min="0" step="1" required></label>
        <label>${t("Width")} <input id="region-width" type="number" min="1" step="1" required></label>
        <label>${t("Height")} <input id="region-height" type="number" min="1" step="1" required></label>
        <button id="save-region" type="submit">${t("Add region")}</button>
        <button id="cancel-region" type="button" hidden>${t("Cancel edit")}</button>
      </fieldset>
    </form>
    <ol id="selections" aria-label="${t("Selections")}"></ol>
    <button id="clear-selections" type="button">${t("Clear selections")}</button>
    <button id="review-button" type="button">${t("Review request")}</button>
    <section id="review" aria-labelledby="review-title" hidden>
      <h2 id="review-title">${t("Review Markdown request")}</h2>
      <p>${t("Check the instructions and context before copying. Your system may retain or sync clipboard content.")}</p>
      <label>${t("Markdown")} <textarea id="review-text" readonly rows="11"></textarea></label>
      <button id="copy-request" type="button">${t("Copy Markdown")}</button>
      <button id="close-review" type="button">${t("Back to draft")}</button>
      <p id="copy-status" role="status"></p>
    </section>
  </aside>
  </div>
  <script nonce="${nonce}">globalThis.LumorcaLocale = ${locale};</script>
  <script nonce="${nonce}" src="${asset("locale.js")}"></script>
  <script nonce="${nonce}" src="${asset("visual-model.js")}"></script>
  <script nonce="${nonce}" src="${asset("feedback.js")}"></script>
  <script nonce="${nonce}" src="${asset("preview.js")}"></script>
</body>
</html>`;
}
