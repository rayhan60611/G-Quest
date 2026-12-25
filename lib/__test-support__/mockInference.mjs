// Replace only the review module in this isolated Node test process.
// Production has no approval injection parameter or test environment switch.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
export const fixture = require("./inference.json");
const path = require.resolve("../inferenceApproval.ts");
assert.equal(require(path).reviewedInference(), null);
let grant = fixture.approval;
export function review(value) { grant = value; }
require.cache[path].exports = { reviewedInference: () => grant };
