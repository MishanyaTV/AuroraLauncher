// Finder does not inherit the user's interactive shell PATH.
export function javaExecutable(configured) {
  return configured && configured !== "java"
    ? configured
    : process.env.AURORA_JAVA_PATH || "java";
}
