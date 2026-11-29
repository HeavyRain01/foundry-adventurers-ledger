import { mkdirSync, mkdtempSync, renameSync, rmSync, rmdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { releaseZip, writeReleaseZip } from "./distribution.mjs";

const dist = dirname(releaseZip);
mkdirSync(dist, { recursive: true });
const temporary = mkdtempSync(join(dist, ".build-"));
const zip = join(temporary, "release.zip");
try {
  writeReleaseZip(zip);
  renameSync(zip, releaseZip);
  console.log(releaseZip);
} finally {
  rmSync(zip, { force: true });
  rmdirSync(temporary);
}
