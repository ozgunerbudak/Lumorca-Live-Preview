# Roadmap

## V0.1.0

Local desktop preview, static and Vite support, responsive viewports, sample projects, VSIX, release automation, region and opt-in DOM selections, independent request drafts, and reviewed Markdown clipboard handoff.

## Recommended V0.2.0

- Restore selected projects, viewport settings, and entry URLs between VS Code sessions when the user opts in.
- Add a browser-driven Windows acceptance suite covering iframe rendering, CSS viewport measurements, and React Fast Refresh.
- Improve multi-root project discovery and support choosing a static document root such as `public/`.
- Add support for other dev servers after verifying their startup and HMR behavior.
- Evaluate explicit, privacy-reviewed source provenance and optional screenshot attachments separately.
- Reassess supported, versioned agent prefill or submission contracts before implementing an optional adapter.

Source provenance has a local proof of concept. The next step is to prove selected-node integrity and production-grade mapping boundaries before exposing any references in agent prompts. See [the feasibility report](source-provenance.md).

Web adapter coverage expands independently of native and mobile work. Verify real launch and reload behavior for each framework before advertising runtime compatibility. See [framework verification](frameworks.md) and [native/mobile work packages](multiplatform.md).
