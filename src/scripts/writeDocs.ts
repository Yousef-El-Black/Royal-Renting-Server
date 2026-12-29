import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildMarkdown } from "../docs/markdown";

const folder = path.join(__dirname, "../../docs");
mkdirSync(folder, { recursive: true });
writeFileSync(path.join(folder, "API.md"), buildMarkdown());
console.log("Wrote docs/API.md");
