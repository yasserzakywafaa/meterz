// "src/…" and imports without an ending, as the app's bundler resolves them
import { registerHooks } from "node:module";

const root = new URL("../src/", import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("src/")) return next(`${new URL(specifier.slice(4), root)}.ts`, context);
    if (/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier)) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
