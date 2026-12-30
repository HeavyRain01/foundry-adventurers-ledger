function termInputs(lines) {
  const names = new Set();

  for (const { itemInput, parameter, expression } of lines) {
    if (itemInput) names.add(itemInput);
    if (parameter) names.add(parameter);
    for (const match of expression?.matchAll(/@([a-zA-Z][a-zA-Z0-9_]*)/g) ?? []) {
      names.add(match[1]);
    }
  }

  return names;
}

export function inputDestinations({ price, rewards }, text) {
  return {
    price: termInputs(price),
    rewards: termInputs(rewards),
    description: new Set(
      Array.from(text.matchAll(/\{\{([a-zA-Z][a-zA-Z0-9_]*)\}\}/g), (match) => match[1]),
    ),
  };
}
