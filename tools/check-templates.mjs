import { readFile, readdir, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import handlebars from "handlebars";
import beautify from "js-beautify";
import { LOCALE_PREFIX, MODULE_ID } from "../scripts/core/identity.js";
import { templates } from "../scripts/ui/templates/registry.js";

const root = new URL("../", import.meta.url);
const manifest = await readJson("module.json");
const directory = new URL("templates/", root);
const writing = process.argv.includes("--write");

async function readJson(path) {
  return JSON.parse(await readFile(new URL(path, root), "utf8"));
}

function flatten(dictionary, prefix = "") {
  return Object.entries(dictionary)
    .flatMap(([key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof value === "string" && value.trim()) return [path];
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw Error(`Invalid translation: ${path}`);
      }
      return flatten(value, path);
    })
    .sort();
}

async function registeredLocaleKeys() {
  const english = manifest.languages.find((language) => language.lang === "en");
  if (!english) throw Error("Register English as the baseline locale.");
  const baseline = new Set(flatten((await readJson(english.path))[LOCALE_PREFIX], LOCALE_PREFIX));
  for (const { path } of manifest.languages) {
    const keys = flatten((await readJson(path))[LOCALE_PREFIX], LOCALE_PREFIX);
    if (keys.length !== baseline.size || keys.some((key) => !baseline.has(key))) {
      throw Error(`Locale coverage differs from English: ${path}`);
    }
  }
  return baseline;
}

function validateNodes(node, filename, keys) {
  if (node.type === "MustacheStatement" && !node.escaped) {
    throw Error(`Use escaped interpolation in ${filename}:${node.loc.start.line}`);
  }
  if (node.path?.original === "localize") {
    const key = node.params[0];
    if (key?.type !== "StringLiteral" || !keys.has(key.value)) {
      throw Error(`Missing or dynamic template locale key in ${filename}:${node.loc.start.line}`);
    }
  }
  for (const child of node.body ?? []) validateNodes(child, filename, keys);
  if (node.program) validateNodes(node.program, filename, keys);
  if (node.inverse) validateNodes(node.inverse, filename, keys);
}

function codeLines(source) {
  return source
    .replace(/{{!--[\s\S]*?--}}|<!--[^]*?-->|{{![\s\S]*?}}/g, "")
    .split("\n")
    .filter((line) => line.trim()).length;
}

async function checkTemplate(filename, keys) {
  const url = new URL(filename, directory);
  const source = await readFile(url, "utf8");
  const formatted = beautify.html(source, {
    indent_size: 2,
    indent_handlebars: false,
    templating: ["handlebars"],
    wrap_line_length: 100,
    end_with_newline: true,
    eol: "\n",
  });
  if (codeLines(formatted) > 200) throw Error(`Template exceeds 200 code lines: ${filename}`);
  validateNodes(handlebars.parse(source), filename, keys);
  handlebars.precompile(source);
  if (source === formatted) return;
  if (!writing) throw Error(`Run npm run format for ${filename}`);
  await writeFile(url, formatted, "utf8");
}

const files = (await readdir(directory)).filter((name) => name.endsWith(".hbs")).sort();
const registered = Object.values(templates)
  .map((path) => {
    const name = basename(path);
    if (path !== `modules/${MODULE_ID}/templates/${name}`) {
      throw Error(`Invalid template registry path: ${path}`);
    }
    return name;
  })
  .sort();
if (JSON.stringify(files) !== JSON.stringify(registered)) {
  throw Error("Template registry and shipped templates differ.");
}

const keys = await registeredLocaleKeys();
for (const filename of files) await checkTemplate(filename, keys);
for (const path of manifest.styles ?? []) {
  const style = await readFile(new URL(path, root), "utf8");
  const lines = style.replace(/\/\*[\s\S]*?\*\//g, "").split("\n");
  if (lines.filter((line) => line.trim()).length > 200)
    throw Error(`Stylesheet exceeds 200 code lines: ${path}`);
}
