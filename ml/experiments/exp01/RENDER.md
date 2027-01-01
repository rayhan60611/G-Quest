# EXP01 restricted academic demo on Render Free

## Cloud verification on 26 December 2026

The project team verified that [greenquest-exp01-academic](https://greenquest-exp01-academic.onrender.com) was **live** on Render with model `exp01-rf-research-v1`. Private PostgreSQL artifact provisioning succeeded. External PostgreSQL access was disabled after provisioning.

All cloud API tests passed.

| Check | Observed result |
|---|---|
| GET /health without credentials | HTTP 401 |
| Authenticated GET /health | HTTP 200, status `ready` |
| POST /api/recommendations for the six predefined fictional cases | All six Easy, Medium and Hard probability triples matched the local model exactly |
| Unsupported input | HTTP 422 |

These checks verified access controls and agreement between cloud and local inference. They provide no new accuracy evaluation or production release approval. Production gates remain closed.

## Ubuntu provisioning TLS

The provisioning TLS issue was resolved using Ubuntu’s system CA certificates. To reproduce that trust configuration in the local provisioning shell, point OpenSSL to the Ubuntu CA bundle and certificate directory.

```bash
export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
export SSL_CERT_DIR=/etc/ssl/certs
```

The external PostgreSQL connection retains `sslrootcert=system` and `sslmode=verify-full` for certificate chain and hostname verification. No change to the running service is required.

The following runbook is for a future, separately approved setup. Do not repeat provisioning on the live database. Keep the existing render.yaml and production service untouched.

## Before launch

1. Confirm a reviewed source revision is available to Render, including the Phase 26A/B changes to demo.py, academic_api.py and research_bundle.py and the Phase 26C files. Local uncommitted changes are invisible to Render. Exclude all private inputs, bundles, reports and secrets. Never run the training or export scripts during deployment.
2. Check [Free limits](https://render.com/docs/free) and remaining workspace quotas. Use a workspace with a free database slot and no billable overage enabled. Stop if either Free option is unavailable or costs appear. The free database expires after 30 days. Schedule removal after the demo and before expiry. The web service sleeps after 15 idle minutes. Allow a cold start during presentation and use no scheduled pings.
3. On the authorized Linux workstation, from the repository root, prepare a separate environment with CPython 3.12.7 and current system CA certificates. Use a private terminal without tracing, recording or shell debugging.

```bash
python3.12 -m venv ~/.venvs/gquest-academic
source ~/.venvs/gquest-academic/bin/activate
python -V
python -m pip install -r ml/requirements-academic.txt
python -m pip check
sha256sum ../PrivateData/EXP01/exp01-rf-research-v1.skops
```

Require SHA-256 `66fea4a5042b3783c93deb174767851fa2eb7c329bdbe17963617e40a55f7f99`. Stop on any mismatch.

## Provision once

1. In Render Dashboard choose **New → Postgres**, a dedicated name such as greenquest-exp01-db, Frankfurt, PostgreSQL 16 if available and **Free**. Verify zero cost and create. Do not reuse a production database. Use the same workspace and region for both resources.
2. Under **Info → Networking**, remove broad access including 0.0.0.0/0. Temporarily allow only the provisioning workstation's public outbound IPv4 address as a /32. Save and verify. See [Render Postgres connections and access controls](https://render.com/docs/postgresql-creating-connecting).
3. Use a fresh dedicated database. The provisioning account needs database and schema ownership and permission to create roles. The transaction removes PUBLIC database CREATE and TEMP and public schema CREATE. It creates the login `exp01_reader` with no memberships and grants CONNECT, schema USAGE and SELECT on just version and payload. Generate a separate reader password in a password manager from 32 or more random bytes using unpadded base64url (43–128 characters). Keep it separate from the bearer token. Copy the **owner** External Database URL from Connect for this local step only. Use the original hostname and no query options. The script expects a dpg-… host ending in .frankfurt-postgres.render.com for this region. If Render changes the URL format, review it before proceeding. Never weaken TLS checks. Run this Bash block once. Paste the URL only at the hidden prompt.

```bash
(
  set +x
  IFS= read -rs -p 'External database URL: ' EXP01_PROVISION_URL || exit 1
  printf '\n'
  IFS= read -rs -p 'Reader password: ' EXP01_READER_PASSWORD || exit 1
  printf '\n'
  export EXP01_PROVISION_URL EXP01_READER_PASSWORD
  python -B -m ml.experiments.exp01.provision_academic
)
```

4. **Immediately remove every external IP entry and save, even on failure.** Confirm the Networking allowlist is empty. Clear the clipboard. The subshell discards both inputs. Never enable SQL debugging or credential logging. Role creation, SCRAM setup and artifact storage commit together. If the provider refuses role management, stop and leave the service offline. Never substitute owner credentials. Internal connectivity remains available. Require the digest and commit confirmation. A repeat refuses an existing table. If commit status is uncertain, keep access closed and verify via authenticated service startup or retire the dedicated database before starting over. Never overwrite an unknown table.
5. The script only reads the fixed private bundle, verifies size and digest locally, uses certificate and hostname verification, and verifies the inserted bytes inside the transaction. No survey files are required. No upload endpoint exists.

## Create the separate web service

1. Choose **New → Web Service**, connect the reviewed repository and branch and leave Root Directory empty. Use **Python 3**, Frankfurt, **Free**, name greenquest-exp01-academic or an available variant. Use render.academic.yaml as the settings reference. It describes only the web service. Do not sync the production Blueprint.
2. Set Build Command to `python -m pip install -r ml/requirements-academic.txt`.
3. Set Start Command to `python -m uvicorn ml.experiments.exp01.render_demo:create_app --factory --host 0.0.0.0 --port $PORT --workers 1 --no-access-log`.
4. Under Environment set PYTHON_VERSION to `3.12.7` exactly. Build EXP01_DATABASE_URL in a password manager using only the internal hostname, port and database name from the Dashboard and the new reader credentials. Use the template `postgresql://exp01_reader:<reader-password>@<short-dpg-host>:5432/<database>`. Do not paste the Dashboard's generated owner URL into the service. Set EXP01_DEMO_TOKEN to a fresh password-manager-generated URL-safe token with at least 32 random bytes. Keep both values in restricted server settings. Never set EXP01_PROVISION_URL or EXP01_READER_PASSWORD as separate web service variables. Keep credentials out of Expo, Git, screenshots, HTTP URLs and logs. Internal connections require encryption with the private network's self-signed certificate. Startup checks the reader identity, role attributes and effective privileges before fetching in a read-only transaction. Keep owner access exclusively on the provisioning workstation.
5. Disable Auto-Deploy and previews. Leave Health Check Path blank for [default TCP probes](https://render.com/docs/health-checks). The single worker constructs the verified app before accepting traffic. An unauthenticated HTTP probe on /health would receive 401. Check zero cost again before manually creating the service.
6. After startup, use a trusted HTTPS client with request logging and history disabled. GET /health without credentials must return 401. Add the Authorization header with the Bearer scheme and the private token. Require HTTP 200, status ready and model_version exp01-rf-research-v1. POST /api/recommendations with the same header and application/json using the following fictional body.

```json
{"version":"gquest.difficulty.v1-draft","challenge_id":"car-free-commute","available_minutes_day":{"state":"answered","value":30},"corresponding_habit":{"state":"answered","value":false}}
```

Expect Easy 0.253333, Medium 0.494901 and Hard 0.251766 rounded. Changing 30 to 31 must give 422. Only the six exact examples in demo.py are accepted. Keep the token with the authorized presenter. These are perceived difficulty estimates with no evidence of completion or eligibility.

## Rollback and removal

- For an unexpected response, suspected leak or end of access, suspend the academic web service immediately or delete it. Closing database access alone cannot evict an in-memory model. Rotate compromised tokens. Render [credential rotation](https://render.com/docs/postgresql-credentials) does not manage SQL-created readers. For a compromised reader, retire the dedicated database and repeat the local provisioning process with fresh secrets before restoring service. Never restore an older owner-based deployment. Keep external database access disabled.
- For a code regression, use the academic service's deployment history to restore a previously verified academic revision or manually deploy that revision with the same pin and Python version. Recheck secrets, startup and the smoke tests before resuming. If none exists, leave the service offline. Never switch to the production entry point.
- To decommission, delete the academic web service, then its dedicated Free Postgres database in Settings after checking their names. Remove stored credentials, local client history and any temporary network rules. Verify both resources are gone and the HTTPS endpoint no longer serves predictions. Retain the original private EXP01 file under the project's research retention policy.

## Hybrid-02 · Existing academic service update runbook

**Cloud verified by the project team.** Unauthorized access rejection, authenticated health, all six original predictions, exact local–cloud hybrid parity and unsupported scenario rejection passed. Hybrid-04 adds only a local browser interface. No service update is required. The steps below are for separately approved future changes. The approved route is implemented in the same authenticated app factory as the six-example endpoint. It shares the verified startup model and reader. It requires no database migration, provisioning, token in source, new environment setting, Android update or new Render resource.

1. After separate deployment approval, verify that the reviewed revision includes the new route and is available on the linked repository. Record the current live revision for rollback. Run the [local presenter and tests](../../../internal/hybrid/README.md) first. Leave automated deployment off.
2. On the existing `greenquest-exp01-academic` service verify the unchanged Python 3.12.7 runtime, Free plan, private reader URL, server-side demo token, disabled external PostgreSQL access and default TCP check. Stop if the existing database is unavailable. Do not initialize a replacement or rerun provisioning.
3. Confirm the existing Render build and start commands below. These are service settings. Do not start a local public listener.

```sh
python -m pip install -r ml/requirements-academic.txt
python -m uvicorn ml.experiments.exp01.render_demo:create_app --factory --host 0.0.0.0 --port $PORT --workers 1 --no-access-log
```

4. Only when authorized, use [Render manual deployment](https://render.com/docs/deploys) on that service. Choose **Manual Deploy → Deploy a specific commit** and verify the reviewed SHA before submitting. Retain the prior service settings and production gates.
5. After readiness, repeat the original authenticated health and single-case checks. From the project root run the following commands in the trusted academic environment. Enter the presenter token only at the protected prompt. The cloud command sends one request to `https://greenquest-exp01-academic.onrender.com/api/academic/hybrid-demo`.

```sh
python -B -m internal.hybrid.presenter local
python -B -m internal.hybrid.presenter cloud
```

6. Compare the three displayed triples, versions, eligible offer and order with the verified local example. Confirm 401 for a missing token and 422 for a different authenticated scenario using a trusted non-logging client. A rules-only fallback is not proof of cloud success. If validation fails, suspend access or restore the previously reviewed academic revision using the rollback procedure above. Do not change the allowlist, weights or production configuration to obtain a different order.
