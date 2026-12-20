import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const roots = ["app", "components", "lib", "public", "scripts", "data"];
const bad = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(tsx|ts|css|html|mjs|js|md|json)$/.test(name)) {
      const text = readFileSync(p, "utf8");
      const emEntity = "&" + "mdash;";
      const emNum = "&#" + "8212;";
      const midEntity = "&" + "middot;";
      const midNum = "&#" + "183;";
      const issues = [];
      if (text.includes("\u2014") || text.toLowerCase().includes(emEntity) || text.includes(emNum)) {
        issues.push("em-dash");
      }
      if (text.includes("\u00b7") || text.toLowerCase().includes(midEntity) || text.includes(midNum)) {
        issues.push("middot");
      }
      if (issues.length) bad.push(`${p} (${issues.join(", ")})`);
    }
  }
}

for (const root of roots) {
  try {
    walk(root);
  } catch {}
}

if (bad.length) {
  console.error("Forbidden typography characters found in:\n" + bad.join("\n"));
  process.exit(1);
}
console.log("No em dashes or middots found.");
