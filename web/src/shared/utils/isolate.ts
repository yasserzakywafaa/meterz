/** Keeps a name, a date or a code in one piece inside a sentence of the other writing direction. */
export const isolate = (text: string) => `\u2068${text}\u2069`;
