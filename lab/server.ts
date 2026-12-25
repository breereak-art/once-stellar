import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, existsSync, rmSync } from "node:fs";
let running = false,
  error = "",
  current = false;
const host = "127.0.0.1:4173";
createServer((req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  if (req.headers.host !== host) {
    res.writeHead(403).end();
    return;
  }
  if (req.url === "/") {
    res.setHeader("Content-Type", "text/html");
    res.end(readFileSync("lab/index.html"));
    return;
  }
  if (
    req.url === "/run" &&
    req.method === "POST" &&
    req.headers.origin === "http://" + host &&
    req.headers["x-once"] === "lab" &&
    !running
  ) {
    rmSync("results.json", { force: true });
    running = true;
    current = true;
    error = "";
    const child = spawn(process.execPath, ["lab/run.ts"], {
      stdio: ["ignore", "inherit", "inherit"],
    });
    child.on("close", (code) => {
      running = false;
      if (code !== 0) error = "Run interrupted. See terminal for details.";
    });
    res.end("ok");
    return;
  }
  if (req.url === "/state") {
    const file = current ? "results.json" : "evidence.json";
    let data;
    try {
      if (existsSync(file)) data = JSON.parse(readFileSync(file, "utf8"));
    } catch {}
    res.end(JSON.stringify({ running, error, current, data }));
    return;
  }
  res.writeHead(404).end();
}).listen(4173, "127.0.0.1", () => console.log("http://" + host));
