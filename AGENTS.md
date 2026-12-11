# Development

Use the existing checkout. This project targets local desktop VS Code on Windows first. Use Node 22 or later and npm ci. Run npm run verify before review. Keep the extension independent of AI tools and external services. Keep the Workspace Trust, loopback URL, CSP and explicit script approval boundaries intact. Never publish an extension from development automation.

## Visual feedback

Run `npm run samples:bridge` to prepare the opt-in demo assets. Keep the bridge development-only and retain uninstrumented region selection. Never expand app-data collection, bridge trust, or clipboard and agent permissions implicitly. The Windows integration suite needs `npm ci` in `samples/vite` and tests a real editor Webview.
