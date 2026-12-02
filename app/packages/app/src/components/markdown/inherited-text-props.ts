function shallowEqual(left: object, right: object): boolean {
  if (left === right) return true;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (key) =>
        Object.hasOwn(right, key) && Object.is(Reflect.get(left, key), Reflect.get(right, key)),
    )
  );
}

// The Markdown AST renderer recreates inherited styles for every leaf on every
// tail update. Compare their values while retaining normal identity semantics
// for children, handlers, explicit styles and every other component prop.
export function inheritedTextPropsEqual<T extends { inheritedStyles: object }>(
  left: T,
  right: T,
): boolean {
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (key) =>
        Object.hasOwn(right, key) &&
        (key === "inheritedStyles"
          ? shallowEqual(left.inheritedStyles, right.inheritedStyles)
          : Object.is(Reflect.get(left, key), Reflect.get(right, key))),
    )
  );
}
