const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const exec = promisify(execFile);
async function findJava() {
  const candidates = [];
  if (process.env.JAVA_HOME)
    candidates.push(path.join(process.env.JAVA_HOME, "bin/java"));
  if (process.platform === "darwin") {
    try {
      const { stdout } = await exec("/usr/libexec/java_home", [], {
        timeout: 5000,
      });
      candidates.push(path.join(stdout.trim(), "bin/java"));
    } catch {}
    candidates.push(
      "/opt/homebrew/opt/openjdk@21/bin/java",
      "/opt/homebrew/opt/openjdk/bin/java",
      "/usr/local/opt/openjdk@21/bin/java",
      "/usr/local/opt/openjdk/bin/java",
    );
  }
  for (const candidate of candidates) {
    try {
      await fs.access(candidate, fs.constants.X_OK);
      return candidate;
    } catch {}
  }
  return "java";
}
module.exports = { findJava };
