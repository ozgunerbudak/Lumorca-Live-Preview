# Development

Use the existing checkout. This project targets local desktop VS Code on Windows first. Use Node 22 or later and npm ci. Run npm run verify before review. Keep the extension independent of AI tools and external services. Keep the Workspace Trust, loopback URL, CSP and explicit script approval boundaries intact. Never publish an extension from development automation.

## Visual feedback

Run `npm run samples:bridge` to prepare the opt-in demo assets. Keep the bridge development-only and retain uninstrumented region selection. Never expand app-data collection, bridge trust, or clipboard and agent permissions implicitly. The Windows integration suite needs `npm ci` in `samples/vite` and tests a real editor Webview.

## Preview platforms

Keep iframe logical size separate from display scaling. Preserve the exact-origin CSP and per-hop loopback validation. Add runtime translations to both catalogs and use VS Code manifest localization for contributed labels. Framework smoke fixtures live under `samples/`. Treat desktop and mobile experiments as isolated until their runtime acceptance is verified.
