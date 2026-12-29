export function effectiveInputs({ service, variant, attachment, placeVariant }) {
  const layers = [placeVariant, attachment, variant];

  return (service.parameters ?? []).map((parameter) => {
    if (!["choice", "rollTable"].includes(parameter.type)) return parameter;
    for (const layer of layers) {
      const override = layer?.terms?.inputs?.find(
        (row) => row.name === parameter.name && row.type === parameter.type,
      );

      if (override) return { ...parameter, ...override };
    }

    return parameter;
  });
}
