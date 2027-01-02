import { elementColors } from "src/application/shared/themes";

// First match wins: "ground slab between tie beams" is a slab, "blinding under footings" a footing.
const PATTERNS: [keyof typeof elementColors, RegExp][] = [
  ["column", /\bcolumns?\b|\bpiers?\b|أعمدة|عمود/i],
  ["stair", /\bstairs?\b|سلالم|سلم/i],
  ["slab", /\bslabs?\b|بلاط/i],
  ["wall", /\bwalls?\b|حوائط|حائط/i],
  ["tie_beam", /\btie beams?\b|\bground beams?\b|ميد/i],
  ["beam", /\bbeams?\b|\blintels?\b|كمر/i],
  ["footing", /\bfootings?\b|\bfoundations?\b|\braft\b|\bpile|\bblinding\b|\bexcavat|\bbackfill|قواعد|أساس|لبشة|خوازيق|حفر|ردم/i],
];

/** Colour of the structural element a BOQ description is about, if it names one. */
export const elementColorOf = (description: string): string | undefined => {
  const match = PATTERNS.find(([, pattern]) => pattern.test(description));
  return match && elementColors[match[0]];
};
