import test from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES } from "./challenges.ts";
import { homeQuests } from "./homeQuests.ts";

for (const n of [0,1,2,3]) {
  test("Home preserves ranking and access with " + n + " matches", () => {
    const matches = CHALLENGES.slice(0,n).map(challenge => ({ challenge }));
    const home = homeQuests(null, matches);
    assert.equal(home.showRecommendations, n > 0);
    assert.equal(home.challenge, matches[0]?.challenge);
    assert.deepEqual(home.suggestions, matches.slice(1));
    const active = homeQuests(CHALLENGES[4], matches);
    assert.equal(active.challenge, CHALLENGES[4]);
    assert.deepEqual(active.suggestions, matches.slice(0,2));
    assert.equal(active.showRecommendations, n > 0);
  });
}
