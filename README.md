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

Choose **Desktop** to fill the panel, **Tablet** for 768 × 1024, **Mobile** for 390 × 844, or enter **Custom** dimensions. Landscape places the longer edge horizontally. **Fit to panel** scales presentation while keeping the iframe viewport at the configured CSS dimensions. Browser device APIs, touch, and user-agent emulation are outside this feature.

Static previews reload after relevant saves. Vite previews use native HMR when the app supports it, which can preserve application state. Enable `lumorca.viteReload` when you need debounced full reloads alongside or instead of broken HMR. Full refreshes can reset the page state and return to the entry URL.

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

Use Node.js 22 or later. Run `npm ci`, `npm run verify`, and `npm run package`. The VS Code integration runner is available via `npm run test:integration` on a graphical desktop. Open `samples/static` or `samples/vite` in the extension development host. For Vite, run `npm ci` in the sample before starting the preview.

[Contributing](CONTRIBUTING.md) · [Release procedure](docs/release.md) · [Roadmap](docs/roadmap.md)
