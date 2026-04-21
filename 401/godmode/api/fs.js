const { readFile, writeFile, rename, mkdir } = require("fs/promises");
const { dirname } = require("path");

async function readJsonFile(path) {
  const buf = await readFile(path, "utf8");
  return JSON.parse(buf);
}

async function writeJsonFileAtomic(path, obj, { mode = 0o600 } = {}) {
  const body = JSON.stringify(obj, null, 2) + "\n";
  const dir = dirname(path);
  await mkdir(dir, { recursive: true });
  const tmp = `${path}.${process.pid}.${Date.now().toString(16)}.tmp`;
  await writeFile(tmp, body, { encoding: "utf8", mode });
  await rename(tmp, path);
}

module.exports = { readJsonFile, writeJsonFileAtomic };

