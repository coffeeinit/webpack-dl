# Webpack Source Downloader

Firefox extension. It reads JavaScript source maps loaded by the current tab and saves exposed source files in one ZIP file.

## Install in Firefox

1. Unzip `webpack-source-downloader.zip`.
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Select **Load Temporary Add-on**.
4. Select `manifest.json` from the unzipped folder.
5. Open the target page and wait for full load.
6. Select the extension button.
7. Select **Scan tab and download ZIP**.

Temporary add-ons stop at Firefox restart. Load the extension again after restart.

## Output

```text
<host>-webpack-sources.zip
  webpack/
    src/...
    node_modules/...
    _maps/*.map
    _report.json
```

## Limits

- A source map must exist.
- `sourcesContent` must exist, or the source URL must load.
- Lazy chunks load only after page use. Open each flow first, then scan again.
- Fetch uses no cookies. Private source maps can fail.
- Use the tool only on sites and code with study permission.

## Test

```sh
node test.js
```
