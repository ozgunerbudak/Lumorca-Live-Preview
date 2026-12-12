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

## Visual feedback lifecycle

The overlay measures its own viewport and reverses fit scaling for regions. It has no access to the application DOM. An explicit enable action transfers one port to the current iframe at the configured origin. The application script accepts the port only from its parent at a desktop VS Code Webview origin. Each handshake replaces the previous channel. Navigation, timeout, disconnection and disposal invalidate pending messages. A private shell nonce authenticates privileged clipboard messages and stays out of the application.

The bridge captures trusted selection gestures while element mode is active. It sends an opaque handle, tag, rectangle, filtered CSS, and optional public author annotations. The shell renders pointer-transparent numbered markers. DOM observers and viewport events remeasure active selections. An unambiguous same-key, same-tag replacement can rebind on the same route. An ambiguous, absent or navigated target is stale. Region bounds are viewport-relative snapshots, so changes in dimensions or returning to app interaction can invalidate alignment.

Drafts and instructions stay in the Webview's memory. Review freezes the Markdown snapshot for one explicit clipboard operation at a time. A failed clipboard write can be retried or copied manually. Lumorca does not install, invoke, or send a request to an agent.

## Guided setup

The configure command detects conventional root HTML and Vite projects and shows before/after snapshots in VS Code diff editors. It checks saved contents and dirty editor state again after approval. Setup stages files on the project filesystem, creates a new asset exclusively and replaces only the reviewed HTML with a staged rename. If installation stops after asset creation, the original HTML remains valid and the inert asset can be reused on retry. Removal deletes only the intact marker block from the reviewed HTML. The asset is retained to avoid breaking unrelated user references. The Vite guard is evaluated at build time, with existing Vite configuration, CSP and development scripts preserved.

Source provenance is a separate experiment. The runtime bridge does not resolve paths or source locations. See [source provenance feasibility](source-provenance.md).

## Stable presentation and adapter discovery

The logical iframe viewport is preset or custom. A clipped, size-contained frame box presents its CSS transform at the current fit scale. The bottom drawer occupies editor height. Sizing the drawer cannot change the iframe layout dimensions, navigation URL or DOM identity. Resize observation is batched to one animation frame. The layout and navigation code use separate paths.

The web adapter registry resolves the closest framework root within the chosen workspace. It reads manifests and launch profiles without executing them, reports tool availability and suggests a known loopback address or a launch command for explicit approval. The provider only owns its own terminal. Readiness probes validate every redirect and the final framing headers. The Webview uses an exact-origin CSP. A user-approved navigation or redirect to a different allowed origin resets the Webview so an old origin never acquires broader framing permissions. In-memory drafts are tied to that Webview.

Common provider capabilities, logical regions and lifecycle live in `src/preview-provider.ts`. The DOM bridge and HTTP details stay in the web provider. See [multi-platform feasibility](multiplatform.md).
