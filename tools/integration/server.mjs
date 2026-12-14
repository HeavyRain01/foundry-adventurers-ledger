import { spawn } from "node:child_process";
import { once } from "node:events";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { basename, join, relative, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { MODULE_ID } from "../../scripts/core/identity.js";
import { distributed, extractRelease, releaseZip, workspace } from "../distribution.mjs";
import { cleanRun, ensureSpace, markRun, storageRoot, writeJson } from "./storage.mjs";

export const worldId = "invoices-e2e";
export const markerUrl = "/invoices-e2e-marker.txt";
const foundryBuild = 371;
const coreVersion = `14.${foundryBuild}`;
const witcherVersion = process.env.E2E_FOUNDRY_WITCHER_VERSION ?? "v14.2.1";
const pinnedSystems = { dnd5e: "6.1.2", pf2e: "8.6.1", TheWitcherTRPG: witcherVersion };

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function configuration(systemId) {
  const {
    E2E_FOUNDRY_APP: app,
    E2E_FOUNDRY_LICENSE: license,
    E2E_FOUNDRY_SYSTEM: dnd5e,
    E2E_FOUNDRY_PF2E: pf2e,
    E2E_FOUNDRY_WITCHER: TheWitcherTRPG,
  } = process.env;
  const system = { dnd5e, pf2e, TheWitcherTRPG }[systemId];
  if (!app || !license || !system) {
    throw Error("Set E2E_FOUNDRY_APP, E2E_FOUNDRY_LICENSE and the selected system path.");
  }
  const { release } = readJson(join(app, "package.json"));
  const { id, version } = readJson(join(system, "system.json"));
  if (
    release.generation !== 14 ||
    release.build !== foundryBuild ||
    id !== systemId ||
    version !== pinnedSystems[systemId]
  ) {
    throw Error(
      `Integration fixtures require Foundry ${coreVersion} and ${systemId} ${pinnedSystems[systemId]}.`,
    );
  }
  return { app, license, system, systemId, version };
}

function stage(directory, config, port) {
  const world = join(directory, "Data/worlds", worldId);
  const module = join(directory, "Data/modules", MODULE_ID);
  for (const path of [world, module, join(directory, "Config")])
    mkdirSync(path, { recursive: true });
  cpSync(config.license, join(directory, "Config/license.json"));
  cpSync(config.system, join(directory, "Data/systems", config.systemId), {
    recursive: true,
    filter: (source) =>
      basename(source) !== "LOCK" || !relative(config.system, source).startsWith(`packs${sep}`),
  });
  stageModule(module);
  for (const [moduleId, source] of config.extraModules)
    cpSync(source, join(directory, "Data/modules", moduleId), { recursive: true });
  writeJson(join(world, "world.json"), {
    id: worldId,
    title: "Adventurer’s Ledger disposable integration tests",
    system: config.systemId,
    coreVersion,
    systemVersion: config.version,
  });
  writeJson(join(directory, "Config/options.json"), {
    port,
    hostname: "127.0.0.1",
    upnp: false,
    telemetry: false,
    language: "en",
  });
  writeFileSync(join(directory, "Data", markerUrl.slice(1)), directory);
}

function stageModule(module) {
  if (process.env.E2E_RELEASE === "1") return extractRelease(module);
  for (const entry of distributed)
    cpSync(join(workspace, entry), join(module, entry), { recursive: true });
}

async function assertPortFree(port) {
  const socket = createServer();
  socket.listen(port, "127.0.0.1");
  await once(socket, "listening");
  await new Promise((done) => socket.close(done));
}

function launch(directory, config, port) {
  const server = spawn(
    process.execPath,
    [
      "--import",
      new URL("./loopback.mjs", import.meta.url).href,
      join(config.app, "main.js"),
      `--dataPath=${directory}`,
      `--port=${port}`,
      `--world=${worldId}`,
      "--noupnp",
      "--noipdiscovery",
      "--noupdate",
    ],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  );
  const lines = [];
  server.stdout.on("data", (chunk) => lines.push(chunk.toString()));
  server.stderr.on("data", (chunk) => lines.push(chunk.toString()));
  const closed = new Promise((done) => server.once("close", done));
  const handle = { server, directory, closed, lines };
  server.on("error", (error) => {
    handle.error = error;
    lines.push(String(error));
  });
  return handle;
}

async function stop(handle, cleanup = true) {
  const { server, directory, closed, lines } = handle;
  if (server.exitCode === null && server.signalCode === null && server.pid) server.kill();
  await closed;
  writeFileSync(join(directory, "server.log"), lines.join(""));
  markRun(directory, "stopped", server.pid ?? null);
  if (cleanup && !cleanRun(directory)) throw Error(`Could not clean stopped fixture: ${directory}`);
}

async function waitReady(handle, origin, seconds) {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    if (handle.error) throw handle.error;
    if (handle.server.exitCode !== null) throw Error(`Foundry exited: ${handle.server.exitCode}`);
    const response = await fetch(origin + markerUrl, { signal: AbortSignal.timeout(1000) }).catch(
      () => null,
    );
    if (response?.ok && (await response.text()) === handle.directory) return;
    await delay(500);
  }
  throw Error(`Foundry readiness timed out after ${seconds} seconds.`);
}

function serverSession(directory, config, port, readinessSeconds) {
  const origin = `http://127.0.0.1:${port}`;
  let handle;
  let previousLog = "";
  return {
    origin,
    directory,
    async start() {
      await assertPortFree(port);
      markRun(directory, "starting");
      handle = launch(directory, config, port);
      markRun(directory, "running", handle.server.pid ?? null);
      await waitReady(handle, origin, readinessSeconds);
    },
    async restart() {
      await stop(handle, false);
      previousLog += handle.lines.join("");
      // A killed Windows process leaves the Foundry data lock until it expires.
      if (process.platform === "win32") await delay(10_500);
      await this.start();
    },
    async stop() {
      if (handle) return stop(handle);
      markRun(directory, "stopped");
      cleanRun(directory);
    },
    log: () => previousLog + (handle?.lines.join("") ?? ""),
  };
}

function calendarModules() {
  const { E2E_FOUNDRY_CALENDARIA_VERSION: calendariaVersion = "1.4.11" } = process.env;
  const modules = [
    ["calendaria", calendariaVersion, process.env.E2E_FOUNDRY_CALENDARIA],
    ["3ds-atlas", "1.5.6", process.env.E2E_FOUNDRY_ATLAS],
  ];
  return modules.map(([moduleId, pinned, source]) => {
    const manifest = source && readJson(join(source, "module.json"));
    if (manifest?.id !== moduleId || manifest.version !== pinned)
      throw Error(`Calendaria fixtures require ${moduleId} ${pinned}.`);
    return [moduleId, source];
  });
}

export async function startServer(port, readinessSeconds, systemId, withCalendaria) {
  const config = {
    ...configuration(systemId),
    extraModules: withCalendaria ? calendarModules() : [],
  };
  await assertPortFree(port);
  const root = storageRoot();
  ensureSpace(root, [
    config.system,
    config.license,
    ...config.extraModules.map(([, source]) => source),
    ...(process.env.E2E_RELEASE === "1" ? [releaseZip] : []),
    ...distributed.map((path) => join(workspace, path)),
  ]);
  const directory = mkdtempSync(join(root, "run-"));
  markRun(directory, "provisioning");
  const fixture = serverSession(directory, config, port, readinessSeconds);
  try {
    stage(directory, config, port);
    await fixture.start();
    return fixture;
  } catch (error) {
    await fixture.stop();
    throw Error(`${error.message} Fixture: ${directory}`, { cause: error });
  }
}
