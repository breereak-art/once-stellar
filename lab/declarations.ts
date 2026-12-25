// TypeScript rewrites runtime imports but preserves .ts in declaration modules.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
for (const file of readdirSync("dist").filter((f) => f.endsWith(".d.ts"))) {
  const path = "dist/" + file;
  writeFileSync(path, readFileSync(path, "utf8").replace(/\.ts"/g, '.js"'));
}
