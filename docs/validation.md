# V0.1.0 validation

The Linux cloud checks cover dependency installation from both lockfiles, TypeScript, ESLint, Prettier, automated tests with real loopback HTTP requests, the Vite sample build, dependency audits, and VSIX packaging. The VSIX contains compiled extension code, preview assets, and documentation. Development dependencies are excluded.

The Vite smoke test confirmed a 200 HTML response, React Fast Refresh transformation, and a successful HMR WebSocket handshake.

The Chromium smoke test used a local fixture for the VS Code message API. It showed the static example inside the sandboxed frame, applied the mobile CSS breakpoint at 390 × 844, and navigated to the second page inside the frame. It does not validate desktop VS Code Webview integration.

The Electron integration suite could not start in the cloud. The official VS Code 1.95.3 binary exited because Electron's setuid sandbox helper was unavailable in the required configuration. The test launcher preserves the editor's sandbox and trust controls. Run the integration suite and the [manual acceptance checklist](windows-acceptance.md) on a Windows desktop to verify editor rendering, terminal disposal, and state preservation with Fast Refresh.

## Visual feedback validation

The tests cover scaled and clipped geometry, independent drafts, stable numbering, Unicode serialization, metadata redaction, nonce and payload validation, clipboard errors, and bridge teardown. A DOM fixture tests same-key replacement, ambiguous keys, and interception only during element selection.

The Windows CI integration runner starts the React/Vite sample with its development-only bridge and checks the Fast Refresh transform. In VS Code it checks static and Vite bridge handshakes, an uninstrumented fallback, focus, numeric region entry and synthetic drag events, stale snapshots, draft isolation, and explicit retry after a simulated clipboard failure. Physical hover and drag gestures, screen reader behavior, Fast Refresh state retention during an actual edit, and paste into a real coding agent are on the manual checklist.

[Visual feedback Linux and Windows CI](https://github.com/ozgunerbudak/Lumorca-Live-Preview/actions/runs/48756526885)
