import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { execFile } from "node:child_process";
const files = {
  "/": ["index.html", "text/html"],
  "/payroll.csv": ["payroll.csv", "text/plain"],
  "/recorded": ["recorded.json", "application/json"],
  "/scope": ["scope.json", "application/json"],
  "/proof": ["../testnet-replay-2026-12-20.json", "application/json"],
};
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.headers.host !== "127.0.0.1:4173") {
    res.writeHead(403).end();
    return;
  }
  if (req.method === "GET" && Object.hasOwn(files, req.url)) {
    const [file, type] = files[req.url];
    res
      .writeHead(200, { "Content-Type": type + "; charset=utf-8" })
      .end(readFileSync(new URL(file, import.meta.url)));
    return;
  }
  if (
    req.method !== "POST" ||
    req.url !== "/inspect" ||
    req.headers.origin !== "http://127.0.0.1:4173" ||
    req.headers["content-type"] !== "text/csv"
  ) {
    res.writeHead(404).end();
    return;
  }
  let body = "";
  req.setEncoding("utf8");
  try {
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 8192) {
        res.writeHead(413).end();
        return;
      }
    }
  } catch {
    return;
  }
  const child = execFile(
    process.execPath,
    ["--use-env-proxy", "rescue/worker.mjs"],
    { timeout: 30000 },
    (err, out) =>
      res
        .writeHead(err ? 503 : 200, { "Content-Type": "application/json" })
        .end(err ? "{}" : out),
  );
  child.stdin.on("error", () => {}).end(body);
}).listen(4173, "127.0.0.1", () => console.log("http://127.0.0.1:4173"));
