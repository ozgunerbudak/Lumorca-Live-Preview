# Lumorca Live Preview

Open an interactive local web app beside your source code in desktop Visual Studio Code. Preview static sites and Vite apps, and switch between responsive viewport sizes without leaving the editor.

[Türkçe kılavuz](README.tr.md) · [Windows acceptance checklist](docs/windows-acceptance.md)

## Install

Install the VSIX using **Extensions → … → Install from VSIX…**, or run `code --install-extension lumorca-live-preview-0.1.0.vsix`. The extension requires desktop VS Code 1.95 or newer. Windows is the initial target.

## Preview a project

1. Open the local project folder and trust the workspace if you trust its contents.
2. Run **Lumorca: Open Live Preview** from the Command Palette.
3. Choose **Serve workspace index.html**, **Start the workspace Vite server**, or **Connect to a running local server**.
4. For managed Vite, install the project's dependencies first. Read the proposed command and approve it in VS Code. The integrated terminal shows npm output.

Use **Refresh** to reload the configured entry URL, or **Open in Browser** to open that URL externally. Links and forms work inside the preview when they stay on the permitted origin. **Lumorca: Restart Live Preview** restarts an extension-owned server and asks for approval again for Vite. For an existing server, Restart reconnects without stopping the server.

Choose **Desktop** for 1440 × 900, **Tablet** for 768 × 1024, **Mobile** for 390 × 844, or enter **Custom** dimensions. Opening the bottom feedback drawer changes the fit scale and leaves the app’s logical viewport and current page in place. Landscape places the longer edge horizontally. **Fit to panel** scales presentation while keeping the iframe viewport at the configured CSS dimensions. Browser device APIs, touch, and user-agent emulation are outside this feature.

Static previews reload after relevant saves. Vite previews use native HMR when the app supports it, which can preserve application state. Enable `lumorca.viteReload` when you need debounced full reloads alongside or instead of broken HMR. Full refreshes can reset the page state and return to the entry URL.

### Discover a server and navigate

Lumorca starts with the project containing the active editor. If several workspace folders are available and the active editor does not identify one, choose the project folder. Select a conventional local URL such as the Next.js port 3000, a candidate from the project, or **Enter a local server address**. Selecting a candidate is explicit. The extension does not scan arbitrary local services.

A supported project can offer an approved launch. The exact command is displayed before execution. For Next.js and supported ASP.NET Core projects, Lumorca reads the reported URL, including a dynamically assigned port. Enter a relative route or approved loopback URL in the toolbar address bar. Local redirects are followed within a five-hop limit, including a Next.js 307 from `/` to `/tr`. The address reflects the resolved preview entry. Navigation initiated inside a cross-origin iframe can remain opaque to the toolbar.

See the [framework verification matrix](docs/frameworks.md) for tested adapters and limitations. Set **Lumorca › Language** to Auto, Turkish, or English. Auto follows the VS Code display language. Generated request labels follow the preview language, and authored instructions remain as entered. VS Code chooses the language of contributed Command Palette and Settings labels.

## Visual feedback and coding-agent handoff

1. Open **Visual feedback** in a live preview. Choose **Select region** to drag over an area, or enter its X, Y, width and height in CSS pixels. This works with existing local previews without a bridge. Region width and height can be as small as one CSS pixel.
2. To select DOM elements, first opt in from the application, then choose **Enable element selection** in Lumorca. Hover and click, or use Tab and Shift+Tab to move between targets and Enter or Space to select. Press Escape to restore interaction and return focus to the mode selector. Regions and elements can be combined in one request.
3. Add an instruction beneath each selection. Use **New request** to work on a separate draft. Edit a region's bounds, remove individual items, or clear the active request. Drafts stay in the open preview. Returning to application interaction conservatively marks saved regions stale.
4. Open **Review request** and inspect the exact text. Use **Copy Markdown**, then paste it into the coding agent of your choice and decide when to submit it. Check the result in the running preview as your agent changes the application.

### Opt in to element selection

For a conventional static or Vite root, run **Lumorca: Configure Visual Feedback**. Review the proposed changes in the diff editors before applying them. Vite uses a development guard and keeps your Vite configuration intact. Run the command again to review removal of the managed HTML block. Lumorca keeps the bridge file so it cannot remove a script that another page may use.

For custom layouts, run **Lumorca: Export Visual Selection Bridge**, choose a new local file in the development app, and reference it in that app's development page, for example `<script src="lumorca-bridge.js" defer></script>` for static HTML. Keep the script out of production deployments. For Vite, use a server-only HTML transform like the included sample. The manual export creates only the file you choose. Both setup paths keep existing headers and CSP. If the app's CSP prevents loading the script, continue with regions.

For the repository samples, run `npm run samples:bridge` from the repository root. Reopen or refresh the sample before enabling the bridge. The Vite sample loads it only in development. Give important targets a unique `data-lumorca-key="public-element-key"` so a compatible HMR replacement can keep its marker. Optionally set `data-lumorca-route="public-route-label"` on the document root. Use public labels and keep secrets out of these attributes. Use `data-lumorca-private` to exclude a subtree from element selection.

The reviewed export can include the tag, bounds, allowlisted styles and explicit public keys and route labels. Arbitrary DOM text, accessible names, IDs, classes, live URLs, source mappings and screenshots are outside this export. A full navigation ends bridge enrollment and makes existing selections stale. A stale snapshot is still editable and clearly labelled in the review.

## Settings

| Setting               | Default | Purpose                                                                                  |
| --------------------- | ------- | ---------------------------------------------------------------------------------------- |
| `lumorca.port`        | `5173`  | Port for managed Vite; switch ports or connect to the existing server if it is occupied. |
| `lumorca.reloadDelay` | `350`   | Debounce interval in milliseconds.                                                       |
| `lumorca.viteReload`  | `false` | Enable file-triggered full reloads for Vite projects.                                    |

## Troubleshooting

- **Nothing detected:** Open the folder that contains `index.html` or the Vite `package.json` and a `dev` script. You can also connect to an already-running loopback URL.
- **Vite startup fails:** Check the **Lumorca Vite** terminal and the **Lumorca Live Preview** output channel. Managed startup requires npm, installed dependencies and VS Code shell integration in a supported shell. If needed, start the project yourself and connect.
- **Blank frame or blocked embedding:** The webview respects frame policies and its sandbox. Use **Open in Browser** for sites that deny framing, require popups, or redirect to another origin.
- **URL or TLS error:** Use a directly reachable HTTP or HTTPS URL on `127.0.0.1`, `localhost`, or `[::1]`. For HTTPS, both the extension host and browser need to trust the certificate.
- **Restricted Mode or remote workspace:** Open a trusted local folder in desktop VS Code. Remote workspaces, VS Code Web and tunnels are outside V0.1.0.

Lumorca runs locally and uses no account, backend, or telemetry. The previewed application can make requests according to its own code and the browser's policies. See [the architecture](docs/architecture.md) and [security policy](SECURITY.md).

## Develop and package

Use Node.js 22 or later. Run `npm ci`, `npm run verify`, and `npm run package`. The VS Code integration runner is available via `npm run test:integration` on a graphical desktop. Open `samples/static` or `samples/vite` in the extension development host. For Vite, run `npm ci` in the sample before starting the preview or running the VS Code integration suite.

[Contributing](CONTRIBUTING.md) · [Release procedure](docs/release.md) · [Roadmap](docs/roadmap.md)
