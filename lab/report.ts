import { readFileSync, writeFileSync } from "node:fs";
const data = JSON.parse(
  readFileSync(process.argv[2] || "evidence.json", "utf8"),
);
const html = readFileSync("lab/index.html", "utf8");
writeFileSync(
  "ONCE-Chaos-Lab.html",
  html.replace(
    /const saved\s*=\s*null;/,
    () =>
      "const saved=" +
      JSON.stringify({ data }).replaceAll("<", "\\u003c") +
      ";",
  ),
);
