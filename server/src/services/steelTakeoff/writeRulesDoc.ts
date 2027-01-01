/** yarn steel:rules: writes the rules chapter of the Claude skill from the rulebook. */

import fs from "fs";
import path from "path";
import { renderRulesDoc } from "./rulesDoc";

const target = path.resolve(__dirname, "../../../../.claude/skills/steel-takeoff/references/rules.md");
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, renderRulesDoc());
console.log(`Wrote ${target}`);
