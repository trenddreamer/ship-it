// Usage: node measurements/write-measurements.ts <data.json> <schedule.json> <out dir>
//
// Works out the Measurements from what fetch-data.ts fetched and from
// docs/team/schedule.yml (`yq -o=json`), as of now, and writes them to
// <out dir> as measurements.json (the data) and measurements.md (the
// report). It only does I/O: the rules are in measure.ts, the report in
// render.ts, each with its tests.
import * as fs from "node:fs";
import * as path from "node:path";
import type { Data } from "./data.ts";
import { measure } from "./measure.ts";
import { render } from "./render.ts";

const [dataFile, scheduleFile, outDir] = process.argv.slice(2);
if (!dataFile || !scheduleFile || !outDir) {
  console.error("Usage: node write-measurements.ts <data.json> <schedule.json> <out dir>");
  process.exit(1);
}

const measurements = measure({
  data: JSON.parse(fs.readFileSync(dataFile, "utf8")) as Data,
  schedule: JSON.parse(fs.readFileSync(scheduleFile, "utf8")) as unknown,
  now: new Date(),
});

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  path.join(outDir, "measurements.json"),
  `${JSON.stringify(measurements, null, 2)}\n`,
);
fs.writeFileSync(path.join(outDir, "measurements.md"), `${render(measurements)}\n`);
