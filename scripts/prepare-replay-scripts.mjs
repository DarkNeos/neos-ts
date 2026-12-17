import { writeFile } from "node:fs/promises";
import { latestScripts } from "./mycard-replay-scripts.mjs";

const output = process.argv[2];
if (!output) throw Error("Supply the output path for script.zip");
const { source } = await latestScripts();
await writeFile(output, source, { flag: "wx" });
