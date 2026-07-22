import esbuild from "esbuild";
import { builtinModules } from "node:module";
import process from "node:process";

const production = process.argv[2] === "production";
const target = process.argv[3] ?? "all";

if (target === "all" || target === "plugin") {
  await esbuild.build({
    entryPoints: ["src/main.ts"],
    bundle: true,
    external: [
      "obsidian",
      "electron",
      "@codemirror/state",
      "@codemirror/view",
      "@codemirror/language",
      "@lezer/common",
      ...builtinModules,
    ],
    format: "cjs",
    target: "es2022",
    outfile: "main.js",
    sourcemap: production ? false : "inline",
    minify: production,
    treeShaking: true,
    banner: {
      js: "/* Blankmark — generated from audited TypeScript source. */",
    },
  });
}

if (target === "all" || target === "cli") {
  await esbuild.build({
    entryPoints: ["packages/cli/src/cli.ts"],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    outfile: "packages/cli/dist/blankmark.js",
    sourcemap: production ? false : "inline",
    minify: production,
    treeShaking: true,
    banner: { js: "#!/usr/bin/env node" },
  });
}
