#!/usr/bin/env node
// The quick suite: every test/**/*.test.mjs, one process per file. The same file in every module
// (rule C43): change the template's copy, then every module's.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
process.exit(spawnSync(process.execPath, ["--test", "test/**/*.test.mjs"], { cwd: root, stdio: "inherit" }).status ?? 1);
