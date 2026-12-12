# Release procedure

1. Run `npm ci`, `npm run verify`, the VS Code integration tests, and the Windows acceptance checklist.
2. Build with `npm run package` and inspect `lumorca-live-preview-0.1.0.vsix` with `vsce ls --no-dependencies` or an archive viewer.
3. Push a matching version tag such as `v0.1.0` after review. The GitHub Actions workflow creates a draft GitHub Release with the VSIX attached.
4. Verify that the owner controls the `lumorca` Marketplace publisher. Obtain explicit owner approval before publishing. An authorized owner can sign in at Visual Studio Marketplace and upload the verified VSIX to that publisher. Keep publishing credentials outside the repository.

The release workflow creates GitHub drafts only.
