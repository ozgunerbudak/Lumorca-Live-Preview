# Architecture

| Component                           | Responsibility                                                                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `src/extension.ts`                  | Commands, workspace selection, explicit execution approval, terminal lifecycle, watched files, panel and connection recovery. |
| `src/project.ts`                    | Project detection, loopback URL and settings validation, file filtering, debouncing, incoming Webview message validation.     |
| `src/server.ts`                     | Loopback-only HTTP serving, file containment, port checks and cancellable connection probes.                                  |
| `src/view.ts` and `media/preview.*` | CSP-constrained Webview shell, sandboxed iframe, responsive sizing and browser controls.                                      |

## Decisions

1. **Keep preview browser behavior.** A sandboxed cross-origin iframe lets the app use its own scripts, styles, links, and Vite HMR connection. The browser enforces the application server's frame policy. The host shell restricts frame navigation to the configured origin. A nonce protects shell scripts and identifies status messages from the extension. Frame load events cannot reliably distinguish a loaded document from a browser error page.
2. **Keep serving local.** The built-in HTTP server accepts requests for its loopback host and serves a limited set of web assets. It blocks directory listings, private path segments, non-GET/HEAD methods, and resolved paths outside the root. Serve only trusted project folders. Static mode does not implement framework routing, server processing, or directory redirects.
3. **Own only resources we create.** Vite is started in a dedicated VS Code integrated terminal through shell integration. The extension checks the requested port and passes Vite's strict-port flag. Closing the panel disposes its terminal, watcher, probes, and reload timers. Existing servers remain under their owner's control.
4. **Preserve state when browser capabilities allow it.** Native Vite HMR and panel retention can preserve application state. Full refresh loads the configured URL. The host cannot inspect the iframe's current URL, intercept its application errors, or guarantee that a custom dev command respects Vite flags.
5. **Keep the release local-first.** The extension adds no runtime npm dependencies and uses no AI-agent APIs. The application inside the iframe retains its own network behavior.
