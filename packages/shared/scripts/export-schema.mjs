// Writes the definition schema where the Python importer reads it.
import { writeFileSync } from "node:fs";
import { SystemDefinition } from "../dist/definition.js";

const target = new URL("../../../services/importer/src/hireling_importer/definition.schema.json", import.meta.url);
writeFileSync(target, `${JSON.stringify(SystemDefinition, null, 2)}\n`);
