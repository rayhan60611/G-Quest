/// <reference types="jest" />
import { createQuestionnaire } from "../lib/questionnaireV2";
import { buildRuleBasedRecommendationInputs } from "../lib/questionnaireAdapters";

const mockState = {
  challengeProgress: {},
  skipped: { day: "", ids: [] },
  ruleBasedRecommendationInputs: {
    ...buildRuleBasedRecommendationInputs(createQuestionnaire()),
    available_minutes_day: {state: "answered", value: 15},
    electricity_control: {state: "answered", value: "full_control"},
  },
};
const mockListeners = new Set<(status: string) => void>();
const mockCleanup: Array<() => void> = [];
const mockRead = jest.fn(async () => []);
const mockWrite = jest.fn(async () => {});
const mockConnected = jest.fn(async () => ({isConnected:true, isInternetReachable:true}));
jest.mock("../store/useAppStore", () => ({
  useAppStore: Object.assign((selector: (value: typeof mockState) => unknown) => selector(mockState),
    {getState: () => mockState, subscribe: jest.fn()}),
}));
jest.mock("../lib/database", () => ({
  predictionCache: { read: mockRead, write: mockWrite, clear: async () => {} },
}));
jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: {SHA256:"SHA256"}, digestStringAsync: async () => "synthetic",
}));
jest.mock("expo-network", () => ({getNetworkStateAsync: mockConnected}));
jest.mock("react-native", () => ({
  AppState: {currentState:"active", addEventListener: (_: string, callback: (status:string) => void) => {
    mockListeners.add(callback);
    return {remove: () => mockListeners.delete(callback)};
  }},
}));
jest.mock("zustand", () => ({useStore: (store: {getState: () => unknown}) => store.getState()}));
jest.mock("react", () => ({
  useState: (init: () => unknown) => [init(), () => {}],
  useMemo: (fn: () => unknown) => fn(),
  useEffect: (fn: () => () => void) => mockCleanup.push(fn()),
}));

const previous = process.env;
const originalFetch = globalThis.fetch;
const send = jest.fn();
beforeEach(() => {
  jest.useFakeTimers({now: new Date(2026, 11, 20, 10)});
  jest.resetModules();
  jest.clearAllMocks();
  send.mockReset();
  globalThis.fetch = send;
  process.env = {...previous, EXPO_PUBLIC_ONLINE_RECOMMENDATIONS:"true",
    EXPO_PUBLIC_RECOMMENDATION_ORIGIN:"https://synthetic.invalid",
    EXPO_PUBLIC_RECOMMENDATION_MODEL:"fixture-1",
    EXPO_PUBLIC_PREDICTION_TIMEOUT_MS:"", EXPO_PUBLIC_PREDICTION_CACHE_TTL_MS:""};
});
afterEach(() => {
  mockCleanup.splice(0).forEach(fn => fn());
  globalThis.fetch = originalFetch;
  process.env = previous;
  jest.useRealTimers();
});

function hooks(): typeof import("../store/useRecommendations") {
  return require("../store/useRecommendations");
}

test("ordinary hook mounts, consent and foregrounding never read cache or contact API", () => {
  const app = hooks();
  expect(app.useOnlineControls().consent).toBe(false);
  for (let i=0; i<10; i++) {
    if (i===5) app.useOnlineControls().setConsent(true);
    expect(app.useRecommendations()[0].source).toBe("rules");
    mockListeners.forEach(fn => { fn("background"); fn("active"); });
  }
  expect(mockRead).not.toHaveBeenCalled();
  expect(mockConnected).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
  expect(app.getOnlineEfficiency().requests).toBe(0);
});

test("cold start remains interactive until the default 90s deadline, then no retries", async () => {
  const app = hooks();
  send.mockImplementation(() => new Promise(() => {}));
  app.useOnlineControls().setConsent(true);
  const pending = app.useOnlineControls().request();
  await jest.advanceTimersByTimeAsync(89999);
  expect(app.useOnlineControls().status).toBe("loading");
  expect(app.useRecommendations()[0].source).toBe("rules");
  await jest.advanceTimersByTimeAsync(1);
  await pending;
  expect(send.mock.calls[0][1].signal.aborted).toBe(true);
  expect(app.useOnlineControls().status).toBe("fallback");
  await jest.advanceTimersByTimeAsync(120000);
  expect(send).toHaveBeenCalledTimes(1);
  expect(app.getOnlineEfficiency()).toMatchObject({requests:1, totalLatencyMs:90000, fallbacks:1});
});

test("configured TTL retires visible ranks locally without traffic", async () => {
  process.env.EXPO_PUBLIC_PREDICTION_CACHE_TTL_MS = "30000";
  const app = hooks();
  send.mockResolvedValue({ok:true, json:async () => [{
    challenge_id:"energy-saver", schema_version:"gquest.difficulty.v1-draft",
    model_version:"fixture-1", probabilities:{Easy:1,Medium:0,Hard:0},
  }]});
  app.useOnlineControls().setConsent(true);
  await app.useOnlineControls().request();
  expect(app.useRecommendations()[0].source).toBe("ml");
  expect(mockWrite).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(30000);
  expect(app.useRecommendations()[0].source).toBe("rules");
  expect(send).toHaveBeenCalledTimes(1);
});

test("background cancels a pending prediction without blocking the deck", async () => {
  const app = hooks();
  // No deck hook is mounted while the permission control starts this request.
  send.mockImplementation(() => new Promise(() => {}));
  app.useOnlineControls().setConsent(true);
  const pending = app.useOnlineControls().request();
  await jest.advanceTimersByTimeAsync(10000);
  mockListeners.forEach(fn => fn("background"));
  await pending;
  expect(send.mock.calls[0][1].signal.aborted).toBe(true);
  expect(app.useRecommendations()[0].source).toBe("rules");
  expect(mockWrite).not.toHaveBeenCalled();
});
