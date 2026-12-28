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
      "{scripts,tests}/ui/{calendar,currencies,history,notifications,scheduling,statistics}/**/*.js",
      "scripts/input/**/*.js",
      "scripts/runtime/{calendar,catalog,currencies,history,invoice,notifications,scheduling,shared,statistics}-runtime.js",
      "scripts/runtime/{invoice-hooks,invoice-presenter,roll-deliveries}.js",
      "scripts/ui/{manager,held-invoices,issued-revisions,invoice-list,journal-navigation,review-page}.js",
      "scripts/invoices/{foundry-shared,invoice-core,status-history-core}.js",
      "scripts/core/description.js",
      "scripts/runtime/{register-module,invoice-repository}.js",
      "scripts/ui/{party-invoice,catalog-editor-context,catalog-term-display}.js",
      "scripts/{catalog/copy-quote-core,starter/preset-core,starter/foundry-starter}.js",
      "scripts/invoices/{payment-core,conversion-preview-core,shared-quote-core,quote-exchange}.js",
      "tests/invoices/{conversion-funding,conversion-preview,payment-plan}.test.js",
      "tests/catalog/{starter,copy-quote}.test.js",
      "tests/integration/{currency-*,coin-*,conversion*,converted-installment,statistics-conversion,coc7-payments,pf2e-change,pf2e-currency-*,pf2e-statistics-conversion,witcher-currencies,witcher-exchange,witcher-preview}.spec.js",
      "tests/integration/helpers/{currency-*,denominations,coc7-euro}.js",
      "tests/integration/{invoice-arrival,invoice-pane,mass-reminder,notification-receipts,reminder-delivery,status-history}.spec.js",
      "tests/integration/helpers/{reminder,reminder-trigger,shared-reminder,response-comments}.js",
      "tests/integration/{history-*,shared-reports}.spec.js",
      "scripts/ui/{card-recipients,delivery-receipt,dialogs,invoice-windows,status-history}.js",
      "tests/invoices/{group-copy,history-retry,party-optional-rewards,party-recovery,party-split}.test.js",
      "tests/integration/helpers/{history-*,shared-history,shared-reports}.js",
      "scripts/invoices/{group-copy-core,issuance-core,shared-pending-core}.js",
      "scripts/invoices/{foundry-issuance,history-retry-service,issuance-service,shared-delivery-core}.js",
      "scripts/ui/{composer-validation,transaction}.js",
      "scripts/ui/{shared-actions,shared-cards,shared-context,shared-review,shared-window}.js",
      "tests/integration/{schedule,schedule-recovery,manage-schedules,inn-installments,recurring}.spec.js",
      "tests/integration/helpers/{schedule,schedule-grid}.js",
      "tests/integration/statistics-api.spec.js",
      "tests/runtime/{layers,readability}.test.js",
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
