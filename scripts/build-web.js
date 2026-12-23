// The static host uses the same two URL roots as Express.
const { cpSync } = require("node:fs");
const path = require("node:path");

const frontend = path.resolve(__dirname, "../frontend");
const output = path.resolve(__dirname, "../dist/web");
cpSync(path.join(frontend, "customer"), output, { recursive: true });
cpSync(path.join(frontend, "admin"), path.join(output, "admin"), { recursive: true });
