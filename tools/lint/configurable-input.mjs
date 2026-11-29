const physicalKey =
  /^(?:Key[A-Z]|Arrow(?:Up|Down|Left|Right)|Numpad(?:Enter|Add|Subtract)|Escape|Enter|Backspace|Delete|Equal|Minus)$/;
export default {
  meta: {
    type: "problem",
    schema: [],
    messages: { physical: "Physical shortcut keys belong in the input registration defaults." },
  },
  create(context) {
    const filename = `/${context.filename.replaceAll("\\", "/")}`;
    if (
      filename.endsWith("/scripts/input/actions.js") ||
      filename.endsWith("/scripts/input/native-controls.js")
    )
      return {};
    return {
      Literal(node) {
        if (
          typeof node.value === "string" &&
          physicalKey.test(node.value) &&
          !(node.parent.type === "Property" && ["label", "title"].includes(node.parent.key.name))
        )
          context.report({ node, messageId: "physical" });
      },
    };
  },
};
