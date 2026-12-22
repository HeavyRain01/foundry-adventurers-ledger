import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { MODULE_ID } from "../scripts/core/identity.js";

export const workspace = resolve(import.meta.dirname, "..");
export const distributed = [
  "module.json",
  "README.md",
  "scripts",
  "lang",
  "templates",
  "styles",
  "sounds",
  "examples/everyday/preset.json",
  "examples/everyday/lang",
];
export const releaseZip = join(workspace, "dist", `${MODULE_ID}.zip`);

export function writeReleaseZip(archive) {
  const [command, args] =
    process.platform === "win32"
      ? ["tar.exe", ["-a", "-cf", archive, ...distributed]]
      : ["zip", ["-qr", archive, ...distributed]];
  execFileSync(command, args, { cwd: workspace, stdio: "inherit" });
}

export function extractRelease(target) {
  const [command, args] =
    process.platform === "win32"
      ? ["tar.exe", ["-xf", releaseZip, "-C", target]]
      : ["unzip", ["-q", releaseZip, "-d", target]];
  execFileSync(command, args, { stdio: "inherit" });
}
