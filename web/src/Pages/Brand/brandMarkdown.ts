import {
  BRAND_VERSION,
  LOGO_PACK,
  MARK_BOX,
  MARK_PATH,
  colorRoles,
  contrastLevel,
  contrastPairs,
  elementRoles,
  logoFiles,
  pairRatio,
  statusRoles,
  typeScale,
} from "./brand";
import { FORMAT_LANGUAGES, sampleDate, sampleQuantity } from "./formats";
import enPage from "src/i18n/locales/en/page.json";
import { en as t } from "./text/en";

const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
const list = (items: string[]) => items.map((item) => `- ${item}`).join("\n");
const defs = (items: [string, string][]) => list(items.map(([title, body]) => `**${title}**: ${body}`));

/** The English guide as Markdown, from the same data as the page. */
export const brandMarkdown = (appUrl: string) => {
  const abs = (path: string) => `${appUrl.replace(/\/$/, "")}${path}`;
  const names = { ...t.color.roles, ...t.color.elements };
  const nameOf = (key: string) => (key === "white" ? t.color.white : names[key as keyof typeof names][0]);

  return `${[
    `# Meterz: ${t.title.toLowerCase()} (${t.version.toLowerCase()} ${BRAND_VERSION})`,
    t.dek,
    `Web page: ${abs("/en/brand")}`,
    `## ${t.rules.title}`,
    defs(t.rules.items),
    `## ${t.about.title}`,
    t.about.body,
    `- Headline: ${enPage.features.heroHeadline}\n- Sub-line: ${enPage.features.heroSubheadline}`,
    defs(t.about.promises),
    `## ${t.naming.title}`,
    table(t.naming.head, t.naming.rows),
    `## ${t.voice.title}`,
    defs(t.voice.items),
    `### ${t.voice.formats}`,
    table(
      ["", ...FORMAT_LANGUAGES],
      [
        [t.voice.formatRows.spelling, ...t.voice.spelling],
        [t.voice.formatRows.number, ...FORMAT_LANGUAGES.map(sampleQuantity)],
        [t.voice.formatRows.date, ...FORMAT_LANGUAGES.map(sampleDate)],
        [t.voice.formatRows.address, ...t.voice.address],
      ],
    ),
    `## ${t.logo.title}`,
    t.logo.meaning,
    defs(t.logo.facts),
    `Path of the mark, in a box of ${MARK_BOX.w} × ${MARK_BOX.h} units: \`viewBox="${MARK_BOX.x} ${MARK_BOX.y} ${MARK_BOX.w} ${MARK_BOX.h}"\`, \`${MARK_PATH}\``,
    `### ${t.logo.files}`,
    list(logoFiles.map((file) => `${t.logo.file[file.key]}: ${abs(file.src)}${file.png ? `, ${abs(file.png)}` : ""}`)),
    `All files in one ZIP: ${abs(LOGO_PACK)}`,
    `### ${t.dont}`,
    list(t.logo.donts),
    `## ${t.color.title}`,
    t.color.body,
    table(
      [t.color.role, t.color.light, t.color.dark, t.color.use],
      colorRoles.map((c) => [t.color.roles[c.key][0], c.light, c.dark, t.color.roles[c.key][1]]),
    ),
    `### ${t.color.elementsTitle}`,
    t.color.elementsBody,
    table(
      [t.color.role, t.color.light, t.color.dark, t.color.use],
      elementRoles.map((c) => [t.color.elements[c.key][0], c.light, c.dark, t.color.elements[c.key][1]]),
    ),
    `### ${t.color.statusTitle}`,
    t.color.statusBody,
    table(
      [t.color.role, t.color.light, t.color.dark, t.color.use],
      statusRoles.map((c) => [t.color.status[c.key][0], c.light, c.dark, t.color.status[c.key][1]]),
    ),
    `### ${t.color.contrastTitle}`,
    t.color.contrastBody,
    table(
      ["", t.color.light, t.color.dark],
      contrastPairs.map((pair) => [
        `${nameOf(pair.text)} ${t.color.on} ${nameOf(pair.ground)}`,
        ...(["light", "dark"] as const).map((scheme) => {
          const ratio = pairRatio(pair, scheme);
          return `${ratio.toFixed(1)} : 1 (${contrastLevel(ratio)})`;
        }),
      ]),
    ),
    `## ${t.type.title}`,
    t.type.body,
    defs(t.type.fonts),
    table(
      t.type.head,
      typeScale.map((s) => [t.type.scale[s.key][0], `${s.font} ${s.weight}`, s.size, s.line]),
    ),
    `### ${t.dont}`,
    list(t.type.donts),
    `## ${t.layout.title}`,
    defs(t.layout.items),
    `## ${t.motion.title}`,
    t.motion.body,
    defs(Object.values(t.motion.scenes)),
    list(t.motion.rules),
    `## ${t.use.title}`,
    list(t.use.items),
  ].join("\n\n")}\n`;
};
