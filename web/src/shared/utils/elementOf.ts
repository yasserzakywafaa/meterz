import { elementColors } from "src/application/shared/themes";

// First match wins: "ground slab between tie beams" is a slab, "blinding under footings" a footing.
const PATTERNS: [keyof typeof elementColors, RegExp][] = [
  ["column", /\bcolumns?\b|\bpiers?\b|أعمدة|عمود/i],
  ["slab", /\bslabs?\b|\bstairs?\b|\bwalls?\b|\braft\b|بلاط|سلالم|حوائط|لبشة/i],
  ["beam", /\bbeams?\b|\blintels?\b|كمر|ميد/i],
  ["footing", /\bfootings?\b|\bfoundations?\b|\bpile|\bblinding\b|\bexcavat|\bbackfill|قواعد|أساس|خوازيق|حفر|ردم/i],
];

/** Colour of the structural element a BOQ description is about, if it names one. */
export const elementColorOf = (description: string): string | undefined => {
  const match = PATTERNS.find(([, pattern]) => pattern.test(description));
  return match && elementColors[match[0]];
};
