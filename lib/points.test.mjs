import assert from "node:assert/strict";
import test from "node:test";

import {
  createCheckInEventId,
  getChallengeReward,
  getPendingReward,
  hasProcessedEvent,
  isValidRewardPoints,
  reconcileBalance,
  sumLedger,
  validateRewardCatalog,
} from "./points.ts";
import { CHALLENGES } from "./challenges.ts";

const INVALID_AMOUNTS = [0, -1, -30, 1.5, 0.1, NaN, Infinity, -Infinity];
const NON_NUMBERS = ["30", "", null, undefined, true, {}, []];

function ledger(...points) {
  return points.map((amount, index) => ({
    transactionId: `tx-${index + 1}`,
    participationId: `participation-${index + 1}`,
    points: amount,
    reason: "Completed test challenge (self-reported)",
    awardedAt: "2026-12-08T12:00:00.000Z",
  }));
}

/** A ReadonlySet that is deliberately not a native Set. */
class ReadonlyIdSet {
  #ids;

  constructor(ids) {
    this.#ids = [...ids];
  }

  get size() {
    return this.#ids.length;
  }

  has(value) {
    return this.#ids.includes(value);
  }

  forEach(callback, thisArg) {
    for (const id of this.#ids) {
      callback.call(thisArg, id, id, this);
    }
  }

  *entries() {
    for (const id of this.#ids) {
      yield [id, id];
    }
  }

  keys() {
    return this.#ids.values();
  }

  values() {
    return this.#ids.values();
  }

  [Symbol.iterator]() {
    return this.#ids.values();
  }
}

// ---- isValidRewardPoints ---------------------------------------------------

test("accepts positive whole-number reward amounts", () => {
  for (const amount of [1, 15, 30, 1000, Number.MAX_SAFE_INTEGER]) {
    assert.equal(isValidRewardPoints(amount), true, String(amount));
  }
});

test("rejects zero, negative, fractional and non-finite reward amounts", () => {
  for (const amount of INVALID_AMOUNTS) {
    assert.equal(isValidRewardPoints(amount), false, String(amount));
  }
  assert.equal(isValidRewardPoints(Number.MAX_SAFE_INTEGER + 1), false);
});

test("rejects reward values that are not numbers", () => {
  for (const value of NON_NUMBERS) {
    assert.equal(isValidRewardPoints(value), false, JSON.stringify(value));
  }
});

// ---- getChallengeReward ----------------------------------------------------

test("returns each catalog challenge's GreenPoints unchanged", () => {
  for (const challenge of CHALLENGES) {
    assert.equal(getChallengeReward(challenge), challenge.greenPoints, challenge.id);
  }
  const commute = CHALLENGES.find((challenge) => challenge.id === "car-free-commute");
  assert.equal(getChallengeReward(commute), 30);
});

test("throws for an invalid reward and names the challenge", () => {
  for (const greenPoints of [...INVALID_AMOUNTS, ...NON_NUMBERS]) {
    assert.throws(
      () => getChallengeReward({ id: "broken-quest", greenPoints }),
      /Challenge "broken-quest" has an invalid GreenPoints reward/,
      JSON.stringify(greenPoints),
    );
  }
});

// ---- validateRewardCatalog -------------------------------------------------

test("every current challenge has a valid reward", () => {
  assert.deepEqual(validateRewardCatalog(CHALLENGES), { valid: true });
});

test("reports every invalid challenge together, in catalog order", () => {
  const result = validateRewardCatalog([
    { id: "valid-a", greenPoints: 20 },
    { id: "zero", greenPoints: 0 },
    { id: "valid-b", greenPoints: 15 },
    { id: "fraction", greenPoints: 2.5 },
    { id: "text", greenPoints: "30" },
  ]);

  assert.deepEqual(result, {
    valid: false,
    invalidChallengeIds: ["zero", "fraction", "text"],
  });
});

test("an empty catalog is valid", () => {
  assert.deepEqual(validateRewardCatalog([]), { valid: true });
});

// ---- sumLedger ---------------------------------------------------------------

test("sums every transaction in the ledger", () => {
  assert.equal(sumLedger(ledger(30, 15, 25)), 70);
  assert.equal(sumLedger(ledger(20)), 20);
});

test("an empty ledger sums to zero", () => {
  assert.equal(sumLedger([]), 0);
});

test("throws for an invalid transaction amount and names its position", () => {
  for (const amount of [...INVALID_AMOUNTS, ...NON_NUMBERS]) {
    assert.throws(
      () => sumLedger(ledger(30, amount)),
      /ledger entry 1 has an invalid amount/,
      JSON.stringify(amount),
    );
  }
});

test("throws when the ledger total exceeds the safe integer range", () => {
  assert.throws(
    () => sumLedger(ledger(Number.MAX_SAFE_INTEGER, 1)),
    /too large to represent exactly/,
  );
});

// ---- reconcileBalance --------------------------------------------------------

test("a stored total that matches the ledger is consistent", () => {
  assert.deepEqual(reconcileBalance(70, ledger(30, 15, 25)), {
    consistent: true,
    expectedTotal: 70,
    storedTotal: 70,
    drift: 0,
  });
});

test("reports positive drift when the stored total is too high", () => {
  assert.deepEqual(reconcileBalance(100, ledger(30, 15, 25)), {
    consistent: false,
    expectedTotal: 70,
    storedTotal: 100,
    drift: 30,
  });
});

test("reports negative drift when the stored total is too low", () => {
  assert.deepEqual(reconcileBalance(45, ledger(30, 15, 25)), {
    consistent: false,
    expectedTotal: 70,
    storedTotal: 45,
    drift: -25,
  });
});

test("zero is a valid stored total", () => {
  assert.deepEqual(reconcileBalance(0, []), {
    consistent: true,
    expectedTotal: 0,
    storedTotal: 0,
    drift: 0,
  });
  assert.deepEqual(reconcileBalance(0, ledger(20)), {
    consistent: false,
    expectedTotal: 20,
    storedTotal: 0,
    drift: -20,
  });
});

test("throws for negative, fractional, non-finite and unsafe stored totals", () => {
  for (const storedTotal of [
    -1,
    -30,
    1.5,
    -0.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "70",
    null,
  ]) {
    assert.throws(
      () => reconcileBalance(storedTotal, ledger(30)),
      /stored GreenPoints total must be a whole number of 0 or more/,
      JSON.stringify(storedTotal),
    );
  }
});

test("propagates an invalid ledger entry instead of reconciling against it", () => {
  assert.throws(() => reconcileBalance(30, ledger(30, -5)), /ledger entry 1/);
});

// ---- createCheckInEventId ----------------------------------------------------

test("uses the supplied UUID generator", () => {
  const fixedId = "00000000-0000-4000-8000-000000000001";
  let calls = 0;
  const id = createCheckInEventId(() => {
    calls += 1;
    return fixedId;
  });

  assert.equal(id, fixedId);
  assert.equal(calls, 1);
});

test("returns each value from a sequential supplied generator", () => {
  let next = 0;
  const generator = () => `event-${(next += 1)}`;

  assert.equal(createCheckInEventId(generator), "event-1");
  assert.equal(createCheckInEventId(generator), "event-2");
});

test("throws when the supplied generator returns an empty or non-string value", () => {
  for (const value of ["", undefined, 42]) {
    assert.throws(
      () => createCheckInEventId(() => value),
      /generator returned an empty value/,
      JSON.stringify(value),
    );
  }
});

test("generates non-empty, distinct UUIDs with the runtime's Web Crypto", () => {
  const first = createCheckInEventId();
  const second = createCheckInEventId();

  assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(second, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(first, second);
});

test("falls back to distinct non-empty IDs when Web Crypto is unavailable", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
  try {
    const first = createCheckInEventId();
    const second = createCheckInEventId();

    assert.match(first, /^evt-[0-9a-z]+-[0-9a-z]+-[0-9a-z]{8}$/);
    assert.match(second, /^evt-[0-9a-z]+-[0-9a-z]+-[0-9a-z]{8}$/);
    assert.notEqual(first, second);
  } finally {
    Object.defineProperty(globalThis, "crypto", original);
  }
});

// ---- hasProcessedEvent -------------------------------------------------------

test("detects processed event IDs in a native Set", () => {
  const processed = new Set(["event-1", "event-2"]);

  assert.equal(hasProcessedEvent(processed, "event-1"), true);
  assert.equal(hasProcessedEvent(processed, "event-3"), false);
  assert.equal(hasProcessedEvent(new Set(), "event-1"), false);
});

test("detects processed event IDs in arrays and frozen arrays", () => {
  const processed = ["event-1", "event-2"];

  assert.equal(hasProcessedEvent(processed, "event-2"), true);
  assert.equal(hasProcessedEvent(processed, "event-3"), false);
  assert.equal(hasProcessedEvent(Object.freeze([...processed]), "event-1"), true);
  assert.equal(hasProcessedEvent(Object.freeze([]), "event-1"), false);
  assert.equal(hasProcessedEvent([], "event-1"), false);
});

test("detects processed event IDs in a custom ReadonlySet implementation", () => {
  const processed = new ReadonlyIdSet(["event-1", "event-2"]);
  assert.equal(processed instanceof Set, false);

  assert.equal(hasProcessedEvent(processed, "event-1"), true);
  assert.equal(hasProcessedEvent(processed, "event-3"), false);
});

test("compares event IDs exactly", () => {
  const processed = ["Event-1", "event-1 "];

  assert.equal(hasProcessedEvent(processed, "event-1"), false);
  assert.equal(hasProcessedEvent(new Set(processed), "event-1"), false);
});

// ---- getPendingReward --------------------------------------------------------

const commute = CHALLENGES.find((challenge) => challenge.id === "car-free-commute");

// Local fixture: tests the pending-reward rule independently of catalog
// targets, which can change (GQUEST-35 changed Green Commute from 3 to 1).
const multiStep = { id: "multi-step", greenPoints: 30, targetCount: 3 };

test("returns the challenge reward before the target is reached", () => {
  assert.equal(getPendingReward(multiStep, 0), 30);
  assert.equal(getPendingReward(multiStep, 1), 30);
  assert.equal(getPendingReward(multiStep, 2), 30);
});

test("returns zero at and after the target", () => {
  assert.equal(getPendingReward(multiStep, 3), 0);
  assert.equal(getPendingReward(multiStep, 4), 0);

  const single = { id: "single", greenPoints: 15, targetCount: 1 };
  assert.equal(getPendingReward(single, 0), 15);
  assert.equal(getPendingReward(single, 1), 0);
});

test("throws for an invalid reward even when the challenge is complete", () => {
  for (const greenPoints of [0, -10, 2.5, NaN, "30"]) {
    const challenge = { id: "bad-reward", greenPoints, targetCount: 2 };
    for (const progress of [0, 2, 5]) {
      assert.throws(
        () => getPendingReward(challenge, progress),
        /Challenge "bad-reward" has an invalid GreenPoints reward/,
        `${JSON.stringify(greenPoints)} at progress ${progress}`,
      );
    }
  }
});

test("throws for an invalid target", () => {
  for (const targetCount of [0, -1, 1.5, NaN, Infinity]) {
    assert.throws(
      () => getPendingReward({ id: "bad-target", greenPoints: 20, targetCount }, 0),
      /Challenge "bad-target" has an invalid target/,
      String(targetCount),
    );
  }
});

test("throws for an invalid progress count", () => {
  for (const progress of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(
      () => getPendingReward(commute, progress),
      /Progress for challenge "car-free-commute" must be a whole number of 0 or more/,
      String(progress),
    );
  }
});
