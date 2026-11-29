// Types for the pre-bundled jsdom (api/_lib/pot/jsdom-bundle.cjs).
// The .cjs bundle is built from jsdom by esbuild (see REPORT-1.17.27 / bundle notes):
//   esbuild jsdom-entry.ts --bundle --platform=node --format=cjs --minify \
//     --outfile=api/_lib/pot/jsdom-bundle.cjs --external:canvas
// --format=cjs is REQUIRED: esbuild ESM output leaves `__dirname` undefined
// (jsdom reads its default stylesheet via fs.readFileSync(path.resolve(__dirname,
// "../../browser/default-stylesheet.css"))), and Vercel's loader rejects
// require() of ESM-only leaves inside the jsdom dependency tree.
// Two sibling files must ship with the bundle:
//   api/browser/default-stylesheet.css  (jsdom's default stylesheet, read at runtime)
//   api/_lib/pot/xhr-sync-worker.js    (resolved by jsdom at import time; only
//                                        used for synchronous XHR, which BotGuard never does)
export { JSDOM } from "jsdom";
