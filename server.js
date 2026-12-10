const http = require("http");
const fs = require("fs");
const path = require("path");

const root = __dirname;
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || "0.0.0.0";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".webmanifest": "application/manifest+json",
};

const forbiddenPrefixes = [".git", ".github", ".railway", "node_modules", ".env"];

function decodePath(rawUrl) {
  const withoutQuery = rawUrl.split("?")[0].split("#")[0] || "/";
  return decodeURIComponent(withoutQuery);
}

function resolveTarget(rawUrl) {
  let decoded;
  try {
    decoded = decodePath(rawUrl);
  } catch (error) {
    return { error: 400 };
  }

  const relative = path.normalize(decoded).replace(/^([/\\])+/, "");

  if (!relative || relative === ".") {
    return { file: path.join(root, "index.html"), cache: "no-cache" };
  }

  for (const prefix of forbiddenPrefixes) {
    if (relative === prefix || relative.startsWith(prefix + path.sep)) {
      return { error: 404 };
    }
  }

  const target = path.normalize(path.join(root, relative));
  const normalizedRoot = path.normalize(root);

  if (target !== normalizedRoot && !target.startsWith(normalizedRoot + path.sep)) {
    return { error: 404 };
  }

  const cache = path.extname(target) === ".html" ? "no-cache" : "public, max-age=86400";
  return { file: target, cache };
}

function sendText(res, status, body, headers) {
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers,
  });
  res.end(body);
}

function serveFile(res, target, cache) {
  fs.stat(target, (statError, stat) => {
    if (statError) {
      sendText(res, 404, "Not found");
      return;
    }

    const filePath = stat.isDirectory() ? path.join(target, "index.html") : target;

    fs.stat(filePath, (fileError, fileStat) => {
      if (fileError || !fileStat.isFile()) {
        sendText(res, 404, "Not found");
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const type = mimeTypes[ext] || "application/octet-stream";
      const headers = {
        "Content-Type": type,
        "Content-Length": fileStat.size,
        "Cache-Control": cache,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
      };

      res.writeHead(200, headers);
      const stream = fs.createReadStream(filePath);
      stream.pipe(res);
      stream.on("error", () => res.destroy());
    });
  });
}

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendText(res, 405, "Method not allowed", { Allow: "GET, HEAD" });
    return;
  }

  if (req.url === "/healthz") {
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(JSON.stringify({ ok: true, service: "architect-claude-code-static" }));
    return;
  }

  const route = resolveTarget(req.url);

  if (route.error) {
    sendText(res, route.error, route.error === 400 ? "Bad request" : "Not found");
    return;
  }

  if (req.method === "HEAD") {
    fs.stat(route.file, (error, stat) => {
      if (error) {
        res.writeHead(404, { "Content-Length": 0 });
        res.end();
        return;
      }

      const ext = path.extname(route.file).toLowerCase();
      res.writeHead(200, {
        "Content-Type": mimeTypes[ext] || "application/octet-stream",
        "Content-Length": stat.size,
        "Cache-Control": route.cache,
        "X-Content-Type-Options": "nosniff",
      });
      res.end();
    });
    return;
  }

  serveFile(res, route.file, route.cache);
});

server.listen(port, host, () => {
  console.log("Static server started on " + host + ":" + port);
});
