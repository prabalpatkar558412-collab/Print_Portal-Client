import { spawn } from "node:child_process";
import { resolve } from "node:path";
const child = spawn(
  process.execPath,
  [
    resolve("node_modules/next/dist/bin/next"),
    "dev",
    "--webpack",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3100",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      APP_MODE: "demo",
      E2E_TEST: "true",
      DEMO_DB_PATH: `.data/e2e-${Date.now()}.sqlite`,
      NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3100",
      PAYMENT_PROVIDER: "mock",
    },
  },
);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => {
  process.exitCode = code || 0;
});
