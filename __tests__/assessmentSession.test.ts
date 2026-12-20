/// <reference types="jest" />
import {
  advance, back, choose, confirmationPage, displayAnswer, edit, fields, issuesFor, omit,
  pageOf, rawText, reviewPage, sections, startSession, toggleDetails, typeNumber, type Session,
} from "../lib/assessmentSession";
import { isVisible } from "../lib/questionnaireValidation";
import { createInitialLifestyleQuestionnaire } from "../lib/lifestyleQuestionnaire";

const intro = startSession();
const first = advance(intro).session;
function through(page: number, draft: Session = first) {
  let s = draft;
  for (let i = s.page; i < page; i++) s = advance(s, "skip").session;
  expect(s.page).toBe(page);
  return s;
}

test("review uses singular counts and preserves measurement units", () => {
  for (const [field, expected] of [
    ["electronics_items_year", "1 item/year"],
    ["clothing_items_month", "1 item/month"],
    ["available_minutes_day", "1 minute/day"],
    ["plant_based_capacity_week", "1 meal/week"],
    ["food_waste_incidents_30_days", "1 time in the last 30 days"],
    ["car_km_week", "1 km/week"],
  ] as const) {
    expect(displayAnswer(typeNumber(first, field, "1").q, field)).toBe(expected);
  }
  expect(displayAnswer(typeNumber(first, "electronics_items_year", "2").q, "electronics_items_year")).toBe("2 items/year");
});

test("intro, six ordered sections, progress and review", () => {
  expect(intro.page).toBe(0);
  expect(first.page).toBe(1);
  expect(sections.map(([id]) => id)).toEqual([
    "personalization", "transport", "electricity", "food", "consumption", "preferences",
  ]);
  expect(fields.map(pageOf)).toEqual([1,1,2,2,2,2,2,2,3,3,3,4,4,4,4,4,5,5,5,6]);
  for (let page = 1; page <= 6; page++) expect(through(page).visited).toBe(page);
  const review = through(reviewPage);
  expect(review.visited).toBe(6);
  expect(back(review).page).toBe(6);
  expect(advance({ ...review, visited: 3 }).session.page).toBe(4);
});

test("explicit skipping and empty confirmation are separate choices", () => {
  expect(advance(first).prompt).toBe("skip");
  expect(first.q.answers.existing_habits.state).toBe("untouched");
  const review = through(reviewPage);
  expect(displayAnswer(review.q,"existing_habits")).toBe("Skipped");
  expect(displayAnswer(review.q,"bus_km_week")).toBe("Not answered");
  expect(advance(review).prompt).toBe("empty");
  expect(advance(review).submission).toBeUndefined();
  const result = advance(review,"empty");
  expect(result.submission).toBe(review.q);
  expect(result.session.page).toBe(confirmationPage);
  expect(back(result.session).page).toBe(reviewPage);
});

test("Back keeps valid answers, editing bypasses remaining sections", () => {
  const time = typeNumber(first,"available_minutes_day","15");
  const next = advance(omit(time,"existing_habits","unknown")).session;
  expect(displayAnswer(back(next).q,"available_minutes_day")).toBe("15 minutes/day");
  expect(displayAnswer(next.q,"existing_habits")).toBe("I don’t know");
  const changed = typeNumber(edit(through(reviewPage,next),1),"available_minutes_day","0");
  const review = advance(changed).session;
  expect(review.page).toBe(reviewPage);
  expect(advance(review).submission?.answers.available_minutes_day.value).toBe(0);
});

test.each(["12.5", "12,5", "0"])("decimal input %s", text => {
  const s = typeNumber(through(2),"car_km_week",text);
  expect(rawText(s,"car_km_week")).toBe(text);
  expect(displayAnswer(s.q,"car_km_week")).toBe(text === "0" ? "0 km/week" : "12.5 km/week");
});

test.each(["-2","text","12,","1,000","  "])("invalid replacement %p cannot reach submission", text => {
  const s = typeNumber(typeNumber(through(2),"car_km_week","20"),"car_km_week",text);
  expect(s.q.answers.car_km_week.state).toBe("untouched");
  expect(advance(s,"skip").target).toBe("car_km_week");
  expect(advance({ ...s, page: reviewPage, visited: 6 }).submission).toBeUndefined();
  expect(issuesFor(omit(s,"car_km_week","skipped"))).toEqual([]);
});

test("clearing input restores untouched and prompts before skipping", () => {
  const s = typeNumber(typeNumber(first,"available_minutes_day","2"),"available_minutes_day","");
  expect(s.q.answers.available_minutes_day.state).toBe("untouched");
  expect(advance(s).prompt).toBe("skip");
});

test("habit selection and exclusive options", () => {
  const pick = (s: Session, id: string) => choose(s,"existing_habits",id);
  const s = pick(pick(first,"energy_saving"),"public_transport");
  expect(s.q.answers.existing_habits.value).toHaveLength(2);
  expect(pick(s,"none").q.answers.existing_habits.value).toEqual(["none"]);
  expect(pick(s,"prefer_not_to_answer").q.answers.existing_habits.value).toEqual(["prefer_not_to_answer"]);
  expect(pick(pick(s,"none"),"energy_saving").q.answers.existing_habits.value).toEqual(["energy_saving"]);
});

test("preferences enforce three, toggle, readable labels and exclusive choices", () => {
  const pick = (s: Session, id: string) => choose(s,"preferred_challenges",id);
  const full = ["car-free-commute","energy-saver","device-longevity"].reduce(pick,through(6));
  expect(pick(full,"zero-food-waste").limit).toBe("zero-food-waste");
  expect(pick(full,"zero-food-waste").q).toBe(full.q);
  expect(displayAnswer(pick(full,"energy-saver").q,"preferred_challenges")).toBe("Green Commute\nDevice Longevity");
  for (const id of ["none","undecided"]) expect(pick(full,id).q.answers.preferred_challenges.value).toEqual([id]);
});

test.each(["0","unknown","skipped"])("E1 %s removes E2 answer, text and errors", state => {
  const power = typeNumber(through(3),"electricity_kwh_month","180");
  expect(isVisible("household_size",power.q)).toBe(true);
  for (const text of ["3","-1"]) {
    const s = typeNumber(power,"household_size",text);
    const next = state === "unknown" || state === "skipped" ? omit(s,"electricity_kwh_month",state)
      : typeNumber(s,"electricity_kwh_month","0");
    expect(isVisible("household_size",next.q)).toBe(false);
    expect(rawText(next,"household_size")).toBe("");
    expect(displayAnswer(next.q,"household_size")).toBe("Not applicable");
    expect(issuesFor(next)).toEqual([]);
  }
});

test("collapsed details retain values and reopen for correction", () => {
  const open = toggleDetails(through(4));
  const closed = toggleDetails(typeNumber(open,"beef_meals_week","2"));
  expect(closed.expanded[4]).toBe(false);
  expect(rawText(toggleDetails(closed),"beef_meals_week")).toBe("2");
  const blocked = advance(typeNumber(closed,"beef_meals_week","2.5"),"skip");
  expect(blocked.target).toBe("beef_meals_week");
  expect(blocked.session.expanded[4]).toBe(true);
});

test("warnings persist through review and update when corrected", () => {
  const s = choose(typeNumber(through(2),"car_km_week","0"),"public_transport_feasibility","yes");
  const review = through(reviewPage,s);
  expect(issuesFor(review)[0]).toMatchObject({severity:"warning",questionId:"T4"});
  expect(displayAnswer(review.q,"public_transport_feasibility")).toBe("Yes");
  expect(issuesFor(choose(review,"public_transport_feasibility","no"))).toEqual([]);
});

test("legacy prefill and subsequent edits never mutate the original", () => {
  const original = createInitialLifestyleQuestionnaire();
  original.bus_km_week = {state:"answered",value:12};
  const before = JSON.stringify(original);
  const session = startSession(original);
  expect(rawText(session,"bus_km_week")).toBe("12");
  through(reviewPage,typeNumber(advance(session).session,"bus_km_week","30"));
  expect(JSON.stringify(original)).toBe(before);
});

function savedReview(): Session {
  let s = typeNumber(startSession(), "available_minutes_day", "20");
  s = omit(s, "existing_habits", "unknown");
  s = omit(s, "electricity_control", "skipped");
  s = typeNumber(s, "bus_km_week", "20");
  s = typeNumber(s, "train_km_week", "30");
  s = typeNumber(s, "electricity_kwh_month", "240");
  s = typeNumber(s, "household_size", "2");
  return { ...s, page: reviewPage, visited: sections.length, dirty: false, raw: {},
    q: { ...s.q, carbonContext: ["localBus", "regionalRail", "separateTrips", "separatePower"] } };
}

test.each(sections.map((_, i) => i + 1))("edit section %i in isolation and confirm from review", page => {
  const review = savedReview();
  const draft = edit(review, page);
  expect(draft.page).toBe(page);
  expect(draft.mode.kind).toBe("section");
  expect(draft.q).toBe(review.q);
  const field = fields.find(f => pageOf(f) === page)!;
  const changed = omit(draft, field, "unknown");
  expect(back(changed)).toBe(review);
  const result = advance(changed);
  expect(result.submission).toBeUndefined();
  expect(result.session.page).toBe(reviewPage);
  expect(result.session.q.answers[field].state).toBe("unknown");
  for (const f of fields.filter(f => pageOf(f) !== page)) {
    expect(result.session.q.answers[f]).toEqual(review.q.answers[f]);
  }
  expect(advance(result.session).submission).toEqual(result.session.q);
});

test("invalid edit stays open, cancel restores preceding unsaved review edits", () => {
  const firstEdit = advance(typeNumber(edit(savedReview(), 1), "available_minutes_day", "42")).session;
  const invalid = typeNumber(edit(firstEdit, 2), "bus_km_week", "-3");
  const result = advance(invalid);
  expect(result.target).toBe("bus_km_week");
  expect(result.session.page).toBe(2);
  expect(back(result.session)).toBe(firstEdit);
  expect(rawText(firstEdit, "available_minutes_day")).toBe("42");
});

test("only affected confirmations expire and retyping identical amounts keeps them", () => {
  const review = savedReview();
  const clear = typeNumber(edit(review, 2), "bus_km_week", "");
  expect(advance(typeNumber(clear, "bus_km_week", "20")).session.q).toEqual(review.q);
  expect(advance(typeNumber(clear, "bus_km_week", "25")).session.q.carbonContext)
    .toEqual(["regionalRail", "separatePower"]);
  expect(advance(typeNumber(edit(review, 2), "car_km_week", "12")).session.q.carbonContext)
    .toEqual(["localBus", "regionalRail", "separatePower"]);
});

test("temporary E1 clearing keeps current residents, saved zero clears hidden size", () => {
  const review = savedReview();
  const residents = typeNumber(edit(review, 3), "household_size", "4");
  const blank = typeNumber(residents, "electricity_kwh_month", "");
  const restored = advance(typeNumber(blank, "electricity_kwh_month", "240")).session;
  expect(restored.q.answers.household_size.value).toBe(4);
  expect(restored.q.carbonContext).toEqual(review.q.carbonContext);
  const zero = advance(typeNumber(blank, "electricity_kwh_month", "0")).session;
  expect(zero.q.answers.household_size.state).toBe("untouched");
  expect(zero.q.carbonContext).toEqual(["localBus", "regionalRail", "separateTrips"]);
});

test("initial navigation remains sequential and explicit skipping still requires consent", () => {
  let s = startSession();
  for (let page = 1; page <= reviewPage; page++) {
    s = advance(s, "skip").session;
    expect(s.page).toBe(page);
    expect(s.mode.kind).toBe("initial");
  }
  const cleared = typeNumber(edit(savedReview(), 1), "available_minutes_day", "");
  expect(advance(cleared).prompt).toBe("skip");
  expect(advance(cleared, "skip").session.page).toBe(reviewPage);
});
