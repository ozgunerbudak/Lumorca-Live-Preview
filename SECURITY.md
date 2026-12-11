# Security policy

For a suspected vulnerability, use GitHub's **Report a vulnerability** option if available, or contact the repository owner privately. Include the version, prerequisites, and a short reproduction. Remove credentials and private source from any report.

Lumorca requires a trusted local workspace. Managed Vite runs a workspace npm script only after explicit approval. The built-in server listens on loopback and serves a limited set of file types from the chosen root. Only preview projects you trust, and keep private content outside the served root. Local processes can reach the listening port, and trusted project JavaScript can perform its own network requests.

## Visual feedback

The uninstrumented preview records only frame-relative region geometry. Element selection requires an application-authored development bridge and explicit enablement inside the preview. The sandbox and CSP remain in force. The exact-origin connection uses a dedicated port, with per-document teardown and bounded host-side message validation. Treat bridge data as application-controlled.

The bridge excludes input controls, editable and hidden content, nested frames, canvas, video and `data-lumorca-private` subtrees. It omits text, form values, credentials, cookies, storage, raw URLs, source, screenshots and arbitrary HTML or CSS. Public `data-lumorca-key` and `data-lumorca-route` labels and geometric and style fields can still reveal information about the app. Review the Markdown before selecting Copy. System clipboard history and sync are outside Lumorca's control.

The bridge export command writes a new file only after the user chooses a destination. Guided setup previews the exact HTML and bridge changes and writes them only after explicit approval. It never overwrites an unrelated bridge or edits Vite configuration. Drafts remain in memory, and the extension sends no data directly to a coding agent.
