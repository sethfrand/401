import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const port = Number(process.env.PORT || 4173);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function resolvePath(urlPath) {
  const cleanPath = urlPath === "/" ? "/index.html" : urlPath;
  const target = path.normalize(path.join(rootDir, cleanPath));
  if (!target.startsWith(rootDir)) {
    return null;
  }
  return target;
}

createServer(async (request, response) => {
  const targetPath = resolvePath(request.url || "/");
  if (!targetPath) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    const file = await readFile(targetPath);
    const ext = path.extname(targetPath);
    response.writeHead(200, { "Content-Type": mimeTypes[ext] || "text/plain; charset=utf-8" });
    response.end(file);
  } catch {
    response.writeHead(404);
    response.end("Not found");
  }
}).listen(port, () => {
  console.log(`Flight simulator available at http://localhost:${port}`);
});
