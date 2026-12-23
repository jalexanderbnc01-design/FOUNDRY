import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temp = path.join(root, ".build-tmp");
mkdirSync(temp, { recursive: true });
const env = { ...process.env, TEMP: temp, TMP: temp };

for (const [command, args] of [
  ["vite", ["build"]],
  ["esbuild", ["server.ts", "--bundle", "--platform=node", "--format=cjs", "--packages=external", "--sourcemap", "--outfile=dist/server.cjs"]],
]) {
  const executable = process.platform === "win32" ? `${command}.cmd` : command;
  const result = spawnSync(executable, args, { cwd: root, env, shell: process.platform === "win32", stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
