# Windows acceptance checklist

Run these checks in desktop VS Code 1.95 or later on Windows with Node.js 22+ and a supported integrated terminal such as PowerShell. Record the VS Code and Windows versions and any differences in behavior.

- [ ] Install the VSIX into a fresh VS Code profile and open the static sample. Confirm that the panel opens beside the source editor and displays the sample.
- [ ] Click the counter, follow the About link, and return. Save a CSS change and check that the panel reloads. Try Refresh and Open in Browser.
- [ ] Check Desktop, Tablet, Mobile, and Custom views. Resize the panel and verify the displayed CSS dimensions, portrait/landscape rotation, and the sample's mobile breakpoint.
- [ ] Open the Vite sample after `npm ci`. Decline launch and check that no new terminal runs npm. Approve launch and check that the sample loads in the iframe.
- [ ] Increment the React counter and edit text in `App.jsx`. Check that React Fast Refresh updates the text and retains the count. Enable the reload fallback and confirm a full reload on save.
- [ ] Occupy the default Vite port with an independent server. Verify the warning, confirm the existing server still responds, and retry using another port.
- [ ] Stop the Vite command while leaving the terminal open. Verify the error, then restart and approve the new command. Close the panel and verify its terminal and port are released.
- [ ] Connect to a manually started loopback server. Stop it and verify the disconnected or error status. Restart it and verify recovery. Close the preview and confirm the independent server stays up.
- [ ] Confirm Restricted Mode prevents activation and a non-loopback URL is rejected. Try a local page that sends `X-Frame-Options: DENY` and verify that Open in Browser is available.
