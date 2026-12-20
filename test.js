"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { cleanSourcePath, crc32, makeZip } = require("./lib.js");

assert.equal(cleanSourcePath("webpack:///./src/App.jsx?abc"), "src/App.jsx");
assert.equal(cleanSourcePath("webpack://../node_modules/react/index.js"), "__/node_modules/react/index.js");
assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);

(async () => {
  const zip = makeZip([
    { name: "webpack/src/App.jsx", data: "export default function App() {}\n" },
    { name: "webpack/src/util.js", data: "export const x = 1;\n" }
  ]);
  const bytes = Buffer.from(await zip.arrayBuffer());
  fs.writeFileSync("/tmp/webpack-source-downloader-test.zip", bytes);
  assert.equal(bytes.readUInt32LE(0), 0x04034b50);
  console.log("test pass: path, crc32, zip");
})();
