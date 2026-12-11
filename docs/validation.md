# V0.1.0 validation

The Linux cloud checks cover dependency installation from both lockfiles, TypeScript, ESLint, Prettier, automated tests with real loopback HTTP requests, the Vite sample build, dependency audits, and VSIX packaging. The VSIX contains compiled extension code, preview assets, and documentation. Development dependencies are excluded.

The Vite smoke test confirmed a 200 HTML response, React Fast Refresh transformation, and a successful HMR WebSocket handshake.

The Chromium smoke test used a local fixture for the VS Code message API. It showed the static example inside the sandboxed frame, applied the mobile CSS breakpoint at 390 × 844, and navigated to the second page inside the frame. It does not validate desktop VS Code Webview integration.

The Electron integration suite could not start in the cloud. The official VS Code 1.95.3 binary exited because Electron's setuid sandbox helper was unavailable in the required configuration. The test launcher preserves the editor's sandbox and trust controls. Run the integration suite and the [manual acceptance checklist](windows-acceptance.md) on a Windows desktop to verify editor rendering, terminal disposal, and state preservation with Fast Refresh.
