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

## Visual feedback manual acceptance

These checks remain for the owner or a Windows reviewer. CI covers the real Webview fixture with static and Vite bridge enrollment, fallback mode, numeric region entry, focus, drafts, Unicode review and simulated clipboard failure. It does not replace the physical-input, assistive-technology or actual clipboard steps below.

- [ ] Open the uninstrumented About page in the static sample. Drag and resize multiple regions at a scaled mobile viewport. Verify marker numbering, position, keyboard coordinate entry, and stale state after interacting or resizing.
- [ ] Run `npm run samples:bridge`, refresh the static preview, open Visual feedback, and enable the bridge. Hover and click the sample counter. Verify the highlight and number appear without changing the count. Return to Interact and verify the counter works normally.
- [ ] Select the Vite counter, make a compatible edit in `App.jsx`, and verify the same marker and instruction follow the keyed element while Fast Refresh preserves the app's count. Try duplicate keys, navigation, and a full refresh and check stale status and re-enrollment.
- [ ] Use Narrator and a keyboard to open Visual feedback, switch modes, enter a region, edit per-selection instructions and review a batch. Verify Escape restores normal interaction and focus remains visible throughout.
- [ ] Copy a reviewed request containing Turkish text and emoji to the actual Windows clipboard. Paste it into your chosen agent, submit it yourself, and observe the resulting changes in the preview. Verify separate drafts keep their own instructions.
- [ ] Verify a private subtree produces no element context, a server without a bridge falls back to region mode, and closing the panel releases the selection session.

## Guided setup and remediation manual acceptance

- [ ] In clean static and Vite roots, invoke **Lumorca: Configure Visual Feedback**, inspect both diffs, cancel, and confirm neither file changed. Apply on a second run, approve enrollment in the preview, edit unrelated HTML, and remove setup while retaining those edits and the bridge file.
- [ ] Hold unsaved changes to either proposed file, retry setup, and confirm the command requires a saved revision. Verify a conflicting configuration offers manual instructions and region fallback.
- [ ] In element mode, use Tab and Shift+Tab to traverse targets, Enter and Space to add two elements, and Escape to return to the mode control. Check highlights, Narrator announcements, normal application interaction after exit, and absence of unintentionally activated links or controls.
- [ ] Drag one-CSS-pixel-wide and one-CSS-pixel-high rectangles at fractional fit scaling. Verify numeric and pointer geometry agree. A click or exactly zero-area drag produces no item.

## Windows owner retest for WP-18–WP-23

- [ ] Open a running Next.js candidate at `/`. Confirm it reaches `/tr` through a 307, then edit the address bar and test the external-browser action.
- [ ] Use a wide and a narrow editor group. In Desktop mode, open, close and resize the drawer while an app counter has a nonzero value. Verify the app does not flicker or reset and media-query breakpoints remain at 1440 × 900. Repeat on Tablet and Mobile.
- [ ] Choose Turkish and English in Lumorca Language settings, reopen the preview and check toolbar labels, setup prompts, bridge feedback and the reviewed Markdown. Enter Unicode text in both modes and verify it survives export.
- [ ] With Next.js and ASP.NET Core samples, decline startup and verify no command runs. Approve startup in a supported shell and verify the reported dynamic loopback URL, HMR where applicable and cleanup of only the owned terminal.
