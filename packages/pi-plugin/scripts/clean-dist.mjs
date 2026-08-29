import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const distDirectory = fileURLToPath(new URL("../dist/", import.meta.url));

if (process.argv.includes("--all")) {
	rmSync(distDirectory, { recursive: true, force: true });
	process.exit(0);
}

const fixedOutputs = new Set([
	"index.js",
	"subagent-entry.js",
	"historian-calibration-extension.js",
]);

if (existsSync(distDirectory)) {
	for (const filename of readdirSync(distDirectory)) {
		if (
			fixedOutputs.has(filename) ||
			(filename.includes("-") && filename.endsWith(".js"))
		) {
			rmSync(join(distDirectory, filename), { force: true });
		}
	}
}
