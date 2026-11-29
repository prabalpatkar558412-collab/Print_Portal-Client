import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const env = { ...process.env };
const result = spawnSync(
  process.execPath,
  [
    resolve("node_modules/vitest/vitest.mjs"),
    "run",
    "--configLoader",
    "native",
    ...process.argv.slice(2),
  ],
  { stdio: "inherit", env },
);
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
