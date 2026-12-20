"use strict";

const statusBox = document.getElementById("status");
const runButton = document.getElementById("run");

function log(message) {
  statusBox.textContent += `\n${message}`;
  statusBox.scrollTop = statusBox.scrollHeight;
}

async function fetchText(url) {
  const response = await fetch(url, { credentials: "omit", cache: "no-cache" });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

function parseMap(text, mapUrl) {
  const clean = text.replace(/^\)\]\}'\s*/, "");
  const map = JSON.parse(clean);
  if (!Array.isArray(map.sources)) throw new Error(`No sources array in ${mapUrl}`);
  return map;
}

async function loadMap(scriptUrl) {
  const directMapUrl = `${scriptUrl.split("#")[0]}.map`;
  try {
    return { mapUrl: directMapUrl, mapText: await fetchText(directMapUrl) };
  } catch (_) {
    // Fall through to the sourceMappingURL comment in the bundle.
  }

  const bundle = await fetchText(scriptUrl);
  const matches = [...bundle.matchAll(/sourceMappingURL=([^\s'"]+)/g)];
  if (!matches.length) throw new Error(`No source map for ${scriptUrl}`);

  const ref = matches[matches.length - 1][1];
  if (ref.startsWith("data:application/json")) {
    const comma = ref.indexOf(",");
    const payload = ref.slice(comma + 1);
    const mapText = ref.includes(";base64")
      ? decodeURIComponent(escape(atob(payload)))
      : decodeURIComponent(payload);
    return { mapUrl: `${scriptUrl} (inline map)`, mapText };
  }

  const mapUrl = new URL(ref, scriptUrl).href;
  return { mapUrl, mapText: await fetchText(mapUrl) };
}

async function collectTabScripts(tabId) {
  const code = `(() => {
    const urls = new Set();
    for (const script of document.scripts) if (script.src) urls.add(script.src);
    for (const entry of performance.getEntriesByType("resource")) {
      if (/\\.m?js(\\?|#|$)/.test(entry.name)) urls.add(entry.name);
    }
    return { pageUrl: location.href, title: document.title, scripts: [...urls] };
  })()`;
  const results = await browser.tabs.executeScript(tabId, { code });
  return results[0];
}

function uniqueName(name, used, contentKey) {
  if (!used.has(name)) {
    used.set(name, contentKey);
    return name;
  }
  if (used.get(name) === contentKey) return null;

  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let index = 2;
  let candidate = `${stem}-${index}${ext}`;
  while (used.has(candidate) && used.get(candidate) !== contentKey) {
    index += 1;
    candidate = `${stem}-${index}${ext}`;
  }
  if (used.get(candidate) === contentKey) return null;
  used.set(candidate, contentKey);
  return candidate;
}

async function run() {
  runButton.disabled = true;
  statusBox.textContent = "Scan starts.";

  try {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tabs.length) throw new Error("No active tab.");
    const tab = await collectTabScripts(tabs[0].id);
    const scripts = tab.scripts.filter((url) => /^https?:/.test(url));
    log(`Page: ${tab.pageUrl}`);
    log(`Script files: ${scripts.length}`);

    const includeNodeModules = document.getElementById("nodeModules").checked;
    const includeMaps = document.getElementById("maps").checked;
    const encoder = new TextEncoder();
    const files = [];
    const used = new Map();
    const report = {
      pageUrl: tab.pageUrl,
      title: tab.title,
      createdAt: new Date().toISOString(),
      scripts: [],
      sourceFiles: 0,
      skipped: 0,
      errors: []
    };

    for (const scriptUrl of scripts) {
      try {
        const { mapUrl, mapText } = await loadMap(scriptUrl);
        const map = parseMap(mapText, mapUrl);
        report.scripts.push({ scriptUrl, mapUrl, sources: map.sources.length });
        log(`Map: ${map.sources.length} sources`);

        if (includeMaps) {
          const mapName = `webpack/_maps/${cleanSourcePath(new URL(scriptUrl).pathname)}.map`;
          const finalMapName = uniqueName(mapName, used, mapText);
          if (finalMapName) files.push({ name: finalMapName, data: encoder.encode(mapText) });
        }

        for (let i = 0; i < map.sources.length; i++) {
          const source = map.sources[i];
          if (!includeNodeModules && source.includes("node_modules/")) {
            report.skipped += 1;
            continue;
          }

          let content = Array.isArray(map.sourcesContent) ? map.sourcesContent[i] : null;
          if (content == null) {
            try {
              const root = map.sourceRoot ? `${map.sourceRoot.replace(/\/?$/, "/")}` : "";
              const sourceUrl = new URL(root + source, mapUrl).href;
              content = await fetchText(sourceUrl);
            } catch (_) {
              report.skipped += 1;
              continue;
            }
          }

          const name = `webpack/${cleanSourcePath(source)}`;
          const finalName = uniqueName(name, used, content);
          if (!finalName) continue;
          files.push({ name: finalName, data: encoder.encode(content) });
          report.sourceFiles += 1;
        }
      } catch (error) {
        report.errors.push(String(error.message || error));
      }
    }

    if (!report.sourceFiles) {
      throw new Error("No source files found. Open the page first, wait for full load, then run again.");
    }

    files.push({
      name: "webpack/_report.json",
      data: encoder.encode(JSON.stringify(report, null, 2))
    });

    const host = new URL(tab.pageUrl).hostname.replace(/[^a-z0-9.-]/gi, "_");
    const filename = `${host}-webpack-sources.zip`;
    const blob = makeZip(files);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);

    log(`Done: ${report.sourceFiles} source files.`);
    log(`Skipped: ${report.skipped}`);
    log(`Errors: ${report.errors.length}`);
    log(`ZIP: ${filename}`);
  } catch (error) {
    log(`Error: ${error.message || error}`);
  } finally {
    runButton.disabled = false;
  }
}

runButton.addEventListener("click", run);
