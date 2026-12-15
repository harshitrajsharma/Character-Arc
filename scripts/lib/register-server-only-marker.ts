import { register } from "node:module"

export function registerServerOnlyMarker() {
  // Match Next's empty server-only marker for this Node CLI. Keep React on its
  // normal conditions and leave all request handlers inside the application.
  const resolver = `export function resolve(specifier, context, next) {
    if (specifier === "server-only") {
      return next(specifier, {...context, conditions: [...context.conditions, "react-server"]});
    }
    return next(specifier, context);
  }`
  register(`data:text/javascript,${encodeURIComponent(resolver)}`)
}
