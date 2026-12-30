export const steps = [
  "quote",
  "recipients",
  "inputs",
  "price",
  "rewards",
  "presentation",
  "delivery",
  "review",
];

export function composeView(view) {
  return view === "full" ? "full" : "guided";
}

export function purposeFor({ price, rewards }, fallback = "charge") {
  if (price && rewards) return "exchange";
  if (rewards) return "reward";
  if (price) return "charge";

  return fallback;
}

export function routeFor(purpose, inputs) {
  return steps.filter((step) => {
    if (step === "inputs") return inputs;
    if (step === "price") return purpose !== "reward";
    if (step === "rewards") return purpose !== "charge";

    return true;
  });
}

export function removalFor(purpose, terms) {
  if (purpose === "reward" && terms.price) return "price";
  if (purpose === "charge" && terms.rewards) return "rewards";
}

export function termStep(purpose, terms) {
  if (purpose === "reward" || (purpose === "exchange" && terms.price && !terms.rewards))
    return "rewards";

  return "price";
}

export function firstIncomplete(route, invalid) {
  return route.find((step) => invalid.has(step)) ?? "delivery";
}
