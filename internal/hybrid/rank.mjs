// Only the response JSON crosses the local pipe. Never receive a bearer token.
import { display } from "./actual.mjs";

let data = "";
for await (const chunk of process.stdin) data += chunk;
let rows;
try {
  rows = JSON.parse(data);
} catch {
  rows = null;
}
if (!display(rows)) process.exitCode = 1;
