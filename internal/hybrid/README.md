# GreenQuest · Isolated academic hybrid demonstrations

[Hybrid-02](#hybrid-02--actual-exp01-inference) runs the approved fictional scenario through the real forest. Hybrid-01 uses mock scores.

## Hybrid-04 · Browser presentation

Use a trusted POSIX workstation, a modern browser, the existing Node dependencies and the academic Python environment. From the repository root start the default offline and local demonstration.

```bash
cd ~/Desktop/GQuest/Code/G-Quest-08B
source ~/.venvs/gquest-academic/bin/activate
python -B -m internal.hybrid.presentation
```

Open **http://127.0.0.1:8765/** on the same computer. Use the numeric address. Do not forward the port or share the terminal.

1. **Rules Only / Offline** is the initial view. Disconnect Wi-Fi if desired. Explain the fictional profile, three eligible challenges across two priorities and six exclusions. The local rules work without the artifact, internet or credentials. Clicking this mode clears predictions without a request.
2. **Actual Local ML** runs the existing authenticated FastAPI scenario in process with the verified private EXP01 artifact. Compare the three columns. Bars show rounded class probabilities. Only predicted classes can resolve equal priorities. The two priority-one challenges both predicted Hard in verification, so required time kept Energy Saver first among them.
3. **Actual Cloud ML** requires restarting with the command below in the activated environment. Enter the academic bearer at the hidden terminal prompt before opening the page. Only click this button when intending to contact Render. Startup makes no inference request. Blank or missing credentials leave cloud inference unavailable.
4. Use Ctrl+C to end the process and close the tab. Restart to change the token. Never enter it in the browser, source, command line or a file.

```bash
python -B -m internal.hybrid.presentation --cloud
```

### Presentation on 18 January 2027

Before presenting, recheck the Render PostgreSQL expiration in the dashboard. The previously verified date was **25 January 2027**. Confirm that the laptop can read the private bundle described below and start with Rules Only. For a cloud cold start, allow up to 90 seconds after one click. If predictions are unavailable, explain the rules-only fallback and select Actual Local ML for the same fictional inputs. The default launch above also works without cloud credentials. Local inference is a laptop backup, never bundled in production Android.

The [standalone Android presenter](../exp01/README.md#install-and-launch) uses six separate fictional cases. On failure it shows unavailable. Return to the laptop to demonstrate offline ranking.

### Scope and safeguards

The project team reported five successful cloud checks before Hybrid-04. Unauthorized access was rejected, authenticated health passed, all six original predictions passed, hybrid predictions matched local inference exactly and unsupported scenarios were rejected. The browser integration was checked locally with real inference and simulated transport. Presenter evidence confirmed all three modes and rules-only fallback on cloud failure. The successful 1 January 2027 cloud retest matched local probabilities at display precision. This was a presentation check, separate from the earlier exact API comparison and the frozen model evaluation.

The browser sends an empty same-origin POST to a fixed local action. The loopback server checks Host, Origin and a custom header, forbids framing and serves only fixed assets without caching. These checks protect against foreign web pages. Other programs on the same machine could forge headers, so use a trusted single-user workstation. The token stays in Python memory. Only the fixed scenario ID goes to the academic endpoint with bearer authentication. No user forms, accounts, polling, redirects or retries are involved.

The presenter limits inference to 90 seconds. Missing credentials, authentication failures, timeouts and rejected or incomplete predictions leave the local ordering visible. The interface clears previous bars before a request. The shared TypeScript path rechecks eligibility and validates the entire response before ranking. One fixed fictional scenario demonstrates perceived difficulty and integration behavior. It cannot establish accuracy, improved recommendations, external validation or production readiness. Production gates, mobile behavior and rewards remain independent.

## Hybrid-01 · Mock walkthrough

This academic walkthrough uses **fictional answers and synthetic probabilities**. It runs the existing GreenQuest recommendation code with an in-memory transport. It never contacts Render, loads a model, reads an assessment or opens the app database.

### Run the mock locally

From the repository root with project dependencies installed (tested with Node 26.13.0 and the repository's tsx):

```sh
node --import tsx internal/hybrid/run.mjs
node --import tsx internal/hybrid/demo.test.mjs
```

No Expo server, API key, Python or private dataset is needed. Use a standalone Node process. Do not import this harness into the app. It uses the existing Node test helper to verify that the real review is null and temporarily supply a fixture review for `https://synthetic.invalid` in the harness process. The mock transport returns local JSON. The fixture review is cleared after each simulation. A separate process checks production denial without the helper.

### One fictional day

The presenter uses one V2 questionnaire for 27 December 2026. The fictional person has 25 minutes daily, drives 40 km per week, can use transit but cannot replace a short trip by walking or cycling. Public Transport Day is already completed today. Plant-based meals are preferred and already practiced, with a capacity of four per week. The person reported two food waste incidents in 30 days, partial electricity control and a need for assistance with device care.

The engine removes Green Commute for infeasibility, Public Transport Day for completion and Device Longevity because independent maintenance is required. Smart Heating Trim, Zero Single-Use Kit and Home Garden Compost have no V2 lifestyle match. The terminal notes explain these fixed circumstances. They do not determine the eligible list.

| Eligible challenge | Rule priority | Mock Easy / Medium / Hard | Rules position | Hybrid position |
|---|---|---|---:|---:|
| Plant-Based Meal | 2, preferred and practiced | 0.32 / 0.48 / 0.20 | 1 | 1 |
| Energy Saver | 1, novel | 0.28 / 0.51 / 0.21 | 2 | 3 |
| Zero Food Waste | 1, novel | 0.55 / 0.36 / 0.09 | 3 | 2 |

Energy Saver initially precedes Zero Food Waste on required minutes (5 versus 10). The synthetic class estimates break that tie. A lower predicted difficulty cannot displace the higher preference score. The predictions are Medium, Medium and Easy. No Hard prediction is required. The saved round's local action effort labels and rewards are independent of predicted difficulty.

### Mock architecture and fallback

- `lib/recommendations.ts` calls `eligibleToday`, which passes participation history to `src/services/recommender/ruleEngine.ts`. V2 eligibility and preference/novelty scoring come from `lifestyleRules.ts`. The harness reads the real catalogue and uses `recommendationsForToday` for both orders. It saves the first rules-only round in memory and supplies that exact offer on refresh.
- `lib/onlineRecommendations.ts` creates the eligible batch, checks consent and review, validates response IDs, schema, model and probability distributions, and derives ranks from the highest probability. The fake transport deliberately returns results in reverse order. A valid complete map can break equal rule priorities subject to completion history. Equal class estimates retain the local order.
- The offline simulation marks the connection unavailable before transport. Missing returns an empty list, invalid returns probabilities summing to 1.4 and incomplete omits one candidate. Each leaves the original deck available. Tests also remove a probability field and check equal and conflicting predictions, saved variants, point values and progress.
- `store/useRecommendations.ts` handles foreground action, consent, expiry and lifecycle invalidation in the application. This CLI exercises the underlying session directly. It does not mount React Native, write rewards or simulate a real server. Production authorization stays disabled.

## Hybrid-02 · Actual EXP01 inference

The same fictional day now has a separate real-inference path. It imports the shared questionnaire and rule code in `scenario.mjs`, never the mock review helper. It does not activate the production client or use an app account, SQLite, real assessments or rewards storage.

### Local commands

Use a POSIX terminal on the authorized workstation with Node, the existing project dependencies and the academic Python 3.12.7 environment. Local mode needs the existing private bundle at `../PrivateData/EXP01/exp01-rf-research-v1.skops`. No survey or database is required for the local demo. From the repository root run

```bash
source ~/.venvs/gquest-academic/bin/activate
python -B -m internal.hybrid.presenter local
python -B -m internal.hybrid.presenter offline
```

Local mode creates an ephemeral bearer token and invokes FastAPI in process. Offline mode deliberately makes no request and returns exit code 1 after displaying the rules-only order. A successful prediction returns 0. For regression checks run

```bash
python -B -m unittest -v internal.hybrid.test_presenter ml.experiments.exp01.verify_academic
node_modules/.bin/tsx --test internal/hybrid/*.test.mjs
```

### Contract and local result

The authenticated POST to `/api/academic/hybrid-demo` takes exactly this application/json object, without query parameters.

```json
{"scenario_id":"hybrid-academic-v1"}
```

The server builds the three answered inputs below. It returns an array of three Prediction records containing challenge_id, probabilities, schema_version (`gquest.difficulty.v1-draft`) and model_version (`exp01-rf-research-v1`). The original six-example POST remains separate. Missing or incorrect authentication returns 401, invalid scenarios return 422 and prediction failures return 503 without partial results.

| Fictional case | Minutes/day | Habit | Easy | Medium | Hard | Predicted |
|---|---:|---|---:|---:|---:|---|
| Plant-Based Meal | 25 | Yes | 0.45568536 | 0.41519920 | 0.12911544 | Easy |
| Energy Saver | 25 | No | 0.18996276 | 0.38466958 | 0.42536766 | Hard |
| Zero Food Waste | 25 | No | 0.17486536 | 0.31777384 | 0.50736081 | Hard |

**Rules only and hybrid both return Plant-Based Meal → Energy Saver → Zero Food Waste.** The meal has rule priority 2. Energy and waste have priority 1 and both predict Hard, so their existing order stands. The client uses the largest unrounded probability with Easy, Medium, Hard tie order. It never uses differences in confidence to break a predicted-class tie. No label quota applies.

The client checks the complete ID set, versions, finite probabilities, bounds and sum, then rechecks eligibility and the scenario's time and habits before applying ranks to the saved round. Invalid, stale or unavailable results leave local rules in control. The real path uses no synthetic probabilities. Terminal rows are rounded to eight decimals. The test compares all nine API probabilities exactly with direct local inference.

### Explicit cloud CLI

See the [existing service runbook](../../ml/experiments/exp01/RENDER.md). Run only for an intentional live request.

```bash
python -B -m internal.hybrid.presenter cloud
```

Use a trusted foreground terminal. Enter only the academic token at the hidden prompt. Never use command arguments, screenshots, environment files or logs for that token. Only the scenario identifier goes in the body. The client pins the HTTPS host and path, verifies TLS with system trust and refuses redirects. There are no retries or background calls. The request deadline is 90 seconds after token entry. Ctrl+C cancels the request. An unavailable prediction produces a rules-only fallback. The Node ranker receives response JSON only.
