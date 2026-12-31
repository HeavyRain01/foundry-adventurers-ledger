import javascript from "@eslint/js";
import globals from "globals";
import configurableInput from "./tools/lint/configurable-input.mjs";
import inlineMarkup from "./tools/lint/inline-markup.mjs";
import localizedUi from "./tools/lint/localized-ui.mjs";
import readableBindings from "./tools/lint/readable-bindings.mjs";

const declarations = ["const", "let", "var"];
const sections = [...declarations, "function", "export"];

const foundryGlobals = {
  CONFIG: "readonly",
  CONST: "readonly",
  Hooks: "readonly",
  canvas: "readonly",
  foundry: "readonly",
  game: "readonly",
  ui: "readonly",
  PIXI: "readonly",
};

export default [
  { ignores: [".e2e/**", "dist/**", "playwright-report/**", "test-results/**"] },
  {
    ...javascript.configs.recommended,
    plugins: {
      invoices: {
        rules: {
          "configurable-input": configurableInput,
          "inline-markup": inlineMarkup,
          "localized-ui": localizedUi,
          "readable-bindings": readableBindings,
        },
      },
    },
    rules: {
      ...javascript.configs.recommended.rules,
      "no-unused-vars": ["error", { ignoreRestSiblings: true }],
      "max-lines": ["error", { max: 200, skipBlankLines: true, skipComments: true }],
      "max-lines-per-function": [
        "error",
        { max: 30, skipBlankLines: true, skipComments: true, IIFEs: true },
      ],
    },
  },
  {
    files: ["*.mjs", "tools/**/*.mjs", "tests/**/*.js"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["tests/integration/**/*.js"],
    languageOptions: { globals: { ...globals.browser, ...foundryGlobals } },
  },
  {
    files: ["scripts/**/*.js"],
    languageOptions: { globals: { ...globals.browser, ...foundryGlobals } },
    rules: {
      "invoices/configurable-input": "error",
      "invoices/inline-markup": "error",
      "invoices/readable-bindings": "error",
    },
  },
  {
    files: ["scripts/ui/**/*.js", "scripts/input/**/*.js"],
    rules: { "invoices/localized-ui": "error" },
  },
  {
    files: [
      "{scripts,tests}/{domains,controllers,infrastructure}/**/*.js",
      "{scripts,tests}/ui/{blocks,calendar,catalog,compose,currencies,history,individual,notifications,reporting,scheduling,shared,statistics,templates,workspace}/**/*.js",
      "scripts/input/**/*.js",
      "scripts/runtime/**/*.js",
      "scripts/core/description.js",
      "tests/integration/starter/starter*.spec.js",
      "tests/integration/starter/starter.js",
      "tests/integration/**/sf2e*.spec.js",
      "tests/integration/calendar/{simple-calendar-reborn,foundry-world-calendar}.spec.js",
      "tests/integration/**/{currency-*,coin-*,conversion*,converted-installment,statistics-conversion,coc7-payments,pf2e-change,pf2e-currency-*,pf2e-statistics-conversion,witcher-currencies,witcher-exchange,witcher-preview}.spec.js",
      "tests/integration/**/{currency-*,denominations,coc7-euro}.js",
      "tests/integration/**/{loot,permissions,payment-recovery,invoice-arrival,invoice-pane,mass-reminder,notification-receipts,reminder-delivery,status-history}.spec.js",
      "tests/integration/**/{reminder,reminder-trigger,shared-reminder,response-comments}.js",
      "tests/integration/**/{invoice,world,pane-width}.js",
      "tests/integration/**/{history-*,shared-reports}.spec.js",
      "tests/integration/**/{history-*,shared-history,shared-reports}.js",
      "tests/integration/**/{schedule,schedule-recovery,manage-schedules,inn-installments,recurring}.spec.js",
      "tests/integration/**/{schedule,schedule-grid}.js",
      "tests/integration/statistics/statistics-api.spec.js",
      "tests/runtime/{layers,readability,transaction-layers}.test.js",
      "tests/runtime/invoices/**/*.test.js",
      "tools/lint/import-graph.mjs",
    ],
    rules: {
      "padding-line-between-statements": [
        "error",
        { blankLine: "always", prev: "*", next: [...sections, "return"] },
        { blankLine: "always", prev: sections, next: "*" },
        { blankLine: "any", prev: declarations, next: declarations },
      ],
    },
  },
  {
    files: [
      "scripts/core/**/*.js",
      "scripts/**/*-core.js",
      "scripts/controllers/**/*.js",
      "scripts/domains/**/*.js",
      "scripts/**/*-service.js",
    ],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          globals: [...Object.keys(foundryGlobals), "document", "window", "HTMLElement", "Element"],
          checkGlobalObject: true,
        },
      ],
    },
  },
];
