# VertiFarm / VertiSense AI: Run Guide (Windows)

Checked against the code on 2026-12-08. The quick start below was last tested on 2026-12-10: `/ready` returned 200 with all three AI models loaded, and Expo Web returned 200 on port 8081. Every command is PowerShell, run from `D:\farm-app` unless a step says otherwise.

## Quick start (after the first-time setup in section 2)

Open two terminals. In the Claude desktop app, click the terminal icon at the top right of the session view and use **+** for a second tab; Windows Terminal works the same way.

**Terminal A: backend.** Wait for `Application startup complete`.

```powershell
cd D:\farm-app\backend; $env:ALLOW_DEV_AUTH="true"; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

**Terminal B: frontend.** Wait for `Logs for your project will appear below`.

```powershell
cd D:\farm-app; $env:CI="false"; npx expo start --web --port 8081
```

**Check that both are up:**

```powershell
curl.exe http://localhost:8000/ready
```

Then open http://localhost:8081 and sign in with any email and password (dev login).

`$env:ALLOW_DEV_AUTH="true"` lasts only for that terminal, so this works without a `backend\.env` file. If you created `backend\.env` from the template (section 2), you can leave that part out. To stop either server, press `Ctrl+C` in its terminal.

| Service | Entry point | Port | Needed? |
|---|---|---|---|
| FastAPI backend | `backend/app/main.py` → `app.main:app` | 8000 | Yes, for live data and AI (the app can run without it in demo mode) |
| Expo (Metro + web) | `expo-router/entry` (`package.json` `main`) | 8081 | Yes |
| MQTT broker (Mosquitto) | external | 1883 | No. Off by default (`MQTT_ENABLED=false`) and currently broken, see [Known gaps](#known-gaps) |

## What is implemented

- **Database:** in-memory only. `backend/app/db/session.py` creates `db = InMemoryDatabase()`, seeded with user `usr-default`, farms `farm-1` and `farm-2`, zone `z-1` and sensors `s-1` to `s-6`. Nothing reads `DATABASE_URL`, `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` (they are only declared in `config.py`). `backend/app/db/schema.sql` is a reference schema and is never applied. **All data is lost when the backend restarts. No Supabase or Postgres setup is needed.**
- **AI:** three MobileNetV3-Small PyTorch checkpoints are loaded **at import time** (`AIService.__init__`) from `D:\farm-app\models\`:
  - Stage 1, leaf gatekeeper: `mobilenet_v3_small_leaf_gatekeeper.pth` and `..._metadata.json`
  - Stage 2, crop identifier: `mobilenet_v3_small_crop_identifier.pth` and `..._metadata.json`
  - Stage 3, disease classifier: `mobilenet_v3_small_class_weighted.pth` and `..._model_metadata.json`. If that file is missing, it falls back to `mobilenet_v3_small_plant_disease.pth` and `model_metadata.json`.
  All of these files are present. The models run on CUDA if available, otherwise on CPU. You can override any path with `AI_MODEL_PATH`, `AI_GATEKEEPER_MODEL_PATH`, `AI_CROP_MODEL_PATH` and the matching `*_METADATA_PATH` variables.
- **Disease prediction:** `POST /api/v1/ai/scans/diagnose` (multipart `file`, optional `farm_id`, `request_id`) and `POST /api/v1/ai/scans/diagnose-json` (`imageBase64` | `filePath` | `imageUrl`, `farmId`). Both need a Bearer token. Uploads are limited to 10 MB (`AI_MAX_UPLOAD_SIZE_BYTES`).
- **Telemetry in:** `POST /api/v1/telemetry/ingest` over HTTP with the header `X-Device-Key`, or MQTT (see the gaps). Telemetry out: REST plus a WebSocket at `ws://<host>:8000/api/v1/telemetry/ws?token=<jwt>`.
- **Camera:** `GET /api/v1/ai/camera/status` and `POST /api/v1/ai/camera/capture` are stubs. Capture only returns `{"queued": true, "job_id": ...}`, and nothing talks to an ESP32-CAM.
- **Hardware:** there is **no firmware in this repo** (no STM32 or ESP32 sources). The backend only defines the protocol a device must speak; see [Hardware](#hardware-stm32--esp32).
- **Auth:** Google OAuth works when client IDs are set on both sides. Without them, use the dev email login, which is passwordless and needs `ALLOW_DEV_AUTH=true` on the backend.

---

## 1. Prerequisites (one time)

| Tool | Version | Check |
|---|---|---|
| Node.js | 22.x from 22.13, 24.x from 24.3, or 26+ (24.16.0 tested) | `node --version` |
| Python | 3.13 (tested) or 3.12 | `py -0` |
| Git | any | `git --version` |
| Mosquitto (optional) | 2.x, from https://mosquitto.org/download/ | `& "C:\Program Files\mosquitto\mosquitto.exe" -h` |
| Android Studio + SDK (optional) | only for an emulator or `npx expo run:android` | `adb --version` |
| Expo Go (optional) | build for SDK 58, on the phone | — |

Allow PowerShell to run the venv activation script (only for the current user):

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

## 2. First-time setup

### Terminal A: backend

```powershell
cd D:\farm-app\backend
```

```powershell
py -3.13 -m venv .venv
```

If `py -3.13` is not found, use `py -3.12`. If the 3.12 install is broken (see the troubleshooting table), install 3.13 first: `winget install Python.Python.3.13` or `uv python install 3.13`.

```powershell
.\.venv\Scripts\Activate.ps1
```

```powershell
python -m pip install --upgrade pip
```

```powershell
pip install -r requirements.txt
```

`requirements.txt` pulls `torch` and `torchvision` (CPU wheels from PyPI, several hundred MB). If `pytest` later fails with `ModuleNotFoundError: httpx` (Starlette's `TestClient` imports `httpx`, but the file lists `httpx2`), run `pip install httpx`.

Create the backend env file. **This is required.** Without it, `config.py` raises `RuntimeError: JWT_SECRET and DEVICE_SECRET must be set` at import time.

```powershell
Copy-Item .env.example .env
```

The template already sets `ALLOW_DEV_AUTH=true`, which enables built-in dev secrets, dev tokens and passwordless email login. That is fine on your own machine; never deploy it. For a non-dev setup, set `ALLOW_DEV_AUTH=false` and fill in `JWT_SECRET` and `DEVICE_SECRET`, generating each with:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

How the env file is found: `load_dotenv()` searches upward from `backend/app/core/`, so `backend\.env` wins, then `D:\farm-app\.env`. After that it also loads `..\.env` relative to the current directory. Keep the backend settings in `backend\.env`. Both `.env` files are git-ignored.

### Terminal B: frontend

```powershell
cd D:\farm-app
```

```powershell
npm install
```

```powershell
Copy-Item .env.example .env
```

Edit `D:\farm-app\.env`:

| Variable | Value |
|---|---|
| `EXPO_PUBLIC_API_URL` | Web: `http://localhost:8000`. Phone or emulator: `http://<PC_LAN_IP>:8000` (see section 5) |
| `EXPO_PUBLIC_DEMO_MODE` | `false` to use the live backend, `true` to force mock data |
| `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` | optional; leave blank to use the dev email login |

`EXPO_PUBLIC_*` values are inlined when the bundle is built, so **restart Expo with `-c` after any edit**.

### Windows Firewall (phones and ESP32 boards only)

Run in an **elevated** PowerShell, once:

```powershell
New-NetFirewallRule -DisplayName "VertiFarm dev" -Direction Inbound -Protocol TCP -LocalPort 8000,8081,1883 -Action Allow -Profile Private
```

Your Wi-Fi network must be set to **Private** in Windows settings.

## 3. Daily startup (in order)

**Terminal A: backend** (start this first)

```powershell
cd D:\farm-app\backend; .\.venv\Scripts\Activate.ps1
```

```powershell
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Run it from `backend\`, because the module path is `app.main`. `--host 0.0.0.0` is needed for phones and emulators. Startup takes a few seconds while the three models load. `python -m app.main` does the same thing with the same host, port and reload settings.

**Terminal B: Expo**

```powershell
cd D:\farm-app
```

```powershell
$env:CI="false"; npx expo start
```

Then press `w` for web (http://localhost:8081), `a` for an Android emulator or a USB device, or scan the QR code with Expo Go. Web only:

```powershell
$env:CI="false"; npx expo start --web --port 8081
```

Add `-c` to clear the Metro cache after changing `.env`. (`CI=false npx expo start` is bash syntax; in PowerShell, set `$env:CI` first as shown.)

**Terminal C: MQTT broker**: optional. Skip it until the `MQTT_TOPIC_PREFIX` gap is fixed. See section 6.

**Sign in:** on the login screen, use any email (for example `grower@vertifarm.io`) with any password. That goes to `POST /api/v1/auth/login`, which only works when `ALLOW_DEV_AUTH=true`.

## 4. Verify each service

Run these in Terminal C, or any terminal while the backend runs. Use `curl.exe`, not the PowerShell `curl` alias.

```powershell
curl.exe http://localhost:8000/health
```

```powershell
curl.exe http://localhost:8000/ready
```

`/ready` returns 200 with `"status":"ready"` only when all three AI stages are loaded and the seeded DB is present, and 503 otherwise. Its body shows `ai_pipeline.stages.*.loaded` and `mqtt.enabled`. The same checks are also served at `/api/v1/health` and `/api/v1/health/ready`.

API docs: http://localhost:8000/api/v1/docs

Authenticated call. With `ALLOW_DEV_AUTH=true`, the token `test-token` maps to `usr-default`:

```powershell
curl.exe -H "Authorization: Bearer test-token" http://localhost:8000/api/v1/farms
```

Disease prediction, using a sample image from the repo:

```powershell
curl.exe -H "Authorization: Bearer test-token" -F "file=@D:/farm-app/dataset_processed/test/coriander_healthy/$((Get-ChildItem D:\farm-app\dataset_processed\test\coriander_healthy | Select-Object -First 1).Name)" http://localhost:8000/api/v1/ai/scans/diagnose
```

HTTP telemetry ingest. This simulates sensor `s-1` (seeded, paired to `farm-1`). First get its device key; run this in Terminal A's venv, from `backend\`:

```powershell
python -c "from app.core.security import derive_device_key; print(derive_device_key('s-1'))"
```

Then post a reading (PowerShell 7 quoting):

```powershell
curl.exe -X POST http://localhost:8000/api/v1/telemetry/ingest -H "Content-Type: application/json" -H "X-Device-Key: <key from above>" -d '{"sensorId":"s-1","metric":"temperature","value":24.5,"sequenceNumber":1}'
```

Expect `201`. Unknown sensors get `404` (pair them first with `POST /api/v1/sensors`), a wrong key gets `401`, and a duplicate or out-of-range value gets `422`.

**Backend tests** (Terminal A, venv active, from `backend\`). `conftest.py` sets `ALLOW_DEV_AUTH=true` itself:

```powershell
python -m pytest -q
```

A few test modules (`test_*dataset*`, `test_gatekeeper_*`, `test_crop_pipeline`) read the `dataset*` folders and model files in the repo root.

**Frontend checks** (Terminal B):

```powershell
npx tsc --noEmit
```

```powershell
node scripts/test_sensor_alerts.mjs
```

## 5. Physical Android phone or emulator

1. Find your PC's LAN IP: `ipconfig`, then look at the IPv4 address of the Wi-Fi adapter (for example `192.168.1.23`).
2. In `D:\farm-app\.env`, set `EXPO_PUBLIC_API_URL=http://192.168.1.23:8000`. If you leave `localhost`, `services/apiClient.ts` replaces it on native with the Metro host IP from `Constants.expoConfig.hostUri`. An explicit IP is more predictable.
3. The phone and the PC must be on the same Wi-Fi, with the firewall rule from section 2 in place, and the backend started with `--host 0.0.0.0`.
4. Start Expo with `$env:CI="false"; npx expo start -c` and scan the QR code with Expo Go. If the network blocks device-to-device traffic, use `npx expo start --tunnel`. That only tunnels Metro, though; the API URL must still be reachable from the phone.
5. **Emulator:** start an AVD in Android Studio, then press `a` in Expo. The emulator reaches the host at `10.0.2.2`, so set `EXPO_PUBLIC_API_URL=http://10.0.2.2:8000`, or use the LAN IP.
6. **USB device without Wi-Fi:** run `adb reverse tcp:8000 tcp:8000` and `adb reverse tcp:8081 tcp:8081`, then keep `EXPO_PUBLIC_API_URL=http://localhost:8000`.
7. **Native dev build** (the `android/` folder exists): `npx expo run:android`. This needs Android Studio, the JDK and the SDK. Cleartext HTTP is allowed in the debug manifests (`android/app/src/debug/AndroidManifest.xml`).

Check from the phone's browser: `http://<PC_LAN_IP>:8000/health` must load.

## 6. MQTT broker (optional; ingestion currently broken)

> **Blocked:** `mqtt_service.on_connect` subscribes to `f"{settings.MQTT_TOPIC_PREFIX}/#"`, but `Settings` in `backend/app/core/config.py` defines no `MQTT_TOPIC_PREFIX`. Setting `MQTT_ENABLED=true` connects to the broker, then the connect callback raises `AttributeError`, so nothing is subscribed and **no MQTT readings are ingested**. Setting the env var does not help, because the variable is never read. Use HTTP ingest (section 4) until `config.py` adds `MQTT_TOPIC_PREFIX: str = os.getenv("MQTT_TOPIC_PREFIX", "vertifarm")`.

Once that is fixed:

1. Create `D:\farm-app\backend\mosquitto-dev.conf`. Mosquitto 2.x listens only on localhost and refuses anonymous clients by default.
   ```
   listener 1883 0.0.0.0
   allow_anonymous true
   ```
   This is for a local network only. Use `password_file` for anything shared.
2. Terminal C: `& "C:\Program Files\mosquitto\mosquitto.exe" -c D:\farm-app\backend\mosquitto-dev.conf -v`. Stop the Windows "Mosquitto Broker" service first if it holds port 1883: `Stop-Service mosquitto` (elevated).
3. In `backend\.env`, set `MQTT_ENABLED=true`, `MQTT_BROKER_HOST=localhost` and `MQTT_BROKER_PORT=1883`, then restart Terminal A. The log should show `Connected to MQTT broker successfully.` and `/ready` should show `"mqtt":{"enabled":true}`.
4. Test publish:
   ```powershell
   & "C:\Program Files\mosquitto\mosquitto_pub.exe" -h localhost -t vertifarm/farm-1/s-1/telemetry -m '{"metric":"temperature","value":24.5,"seq":1}'
   ```

## Hardware (STM32 / ESP32)

There is no firmware in this repo. A device must do one of the following:

- **HTTP** (authenticated): `POST http://<PC_LAN_IP>:8000/api/v1/telemetry/ingest` with header `X-Device-Key: HMAC-SHA256(DEVICE_SECRET, sensor_id)` as hex (get it with `derive_device_key` as in section 4) and a body of `{"sensorId","metric","value", optional "unit","zoneId","timestamp","sequenceNumber","messageId"}`. The sensor must already be registered: seeded `s-1` to `s-6`, or created with `POST /api/v1/sensors`, which returns the new id (`s-xxxxxx`). Heartbeat: `POST /api/v1/sensors/{sensor_id}/heartbeat` with the same header. Sensors are marked offline after 60 s without data (`SENSOR_OFFLINE_TIMEOUT_SECONDS`).
- **MQTT** (unauthenticated at the app level; see the blocker above): broker `<PC_LAN_IP>:1883`, topic `vertifarm/{farm_id}/{sensor_id}/telemetry` (or `vertifarm/{farm_id}/telemetry`). The payload is one object `{"metric","value","unit","seq"|"sequence_number","message_id","timestamp"}`, a JSON array of them, or `{"farm_id","readings":[...]}`. An unknown `sensor_id` on an existing farm is auto-registered. A missing `farm_id` defaults to `farm-1`.
- **Metrics and accepted ranges:** `temperature` (or `temp`) −40 to 100 °C, `humidity` (or `hum`) 0 to 100 %, `soilMoisture` (or `soil_moisture`, `moisture`) 0 to 100 %, `ph` 0 to 14, `tds` 0 to 5000 ppm, `light` (or `lux`) 0 to 150000 Lux. Values outside these ranges are rejected.
- **ESP32-CAM:** no upload path from the camera exists. To test a camera image, post it to `/api/v1/ai/scans/diagnose` with a user Bearer token.
- **Calibration:** none is applied server-side, so devices must send calibrated values.

## Running without hardware

This is the default. Seeded sensors and telemetry come from the in-memory DB, and you can push readings with `curl` as in section 4. To run **without the backend** as well, set `EXPO_PUBLIC_DEMO_MODE=true` and restart Expo with `-c`: every service then falls back to the mock data in `data/mock/`. In dev builds, the app also falls back to mock data automatically whenever the backend is unreachable (`canUseDemoFallback` in `services/apiClient.ts`). Real HTTP errors such as 401 still show.

## 7. Shutdown

- Terminals A, B and C: press `Ctrl+C`.
- Leave the venv: `deactivate`.
- If a port is still in use: `Get-NetTCPConnection -LocalPort 8000,8081,1883 -State Listen | Select-Object LocalPort,OwningProcess`, then `Stop-Process -Id <pid>`.
- Data in the in-memory DB is gone after shutdown, by design.

## 8. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `RuntimeError: JWT_SECRET and DEVICE_SECRET must be set` | `backend\.env` is missing, or `ALLOW_DEV_AUTH` is not `true`. Run `Copy-Item backend\.env.example backend\.env`. |
| `ModuleNotFoundError: No module named 'app'` | uvicorn or pytest was not run from `D:\farm-app\backend`. |
| `Activate.ps1 cannot be loaded` | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| `ModuleNotFoundError: No module named 'tempfile'` (or another stdlib module) when running `py -3.12` | That Python install is broken. Repair or reinstall Python 3.12, or create the venv with `py -3.13 -m venv .venv`. |
| `/ready` returns 503, with `stages.*.loaded: false` | A model file is missing or an `AI_*_PATH` override is wrong. Check `D:\farm-app\models\` and the backend log at startup. |
| Backend restart is slow with `--reload` | Torch and the three models reload on every file save. Drop `--reload` when you are not editing backend code. |
| App shows mock data although the backend is running | `EXPO_PUBLIC_DEMO_MODE=true`, or the app cannot reach the URL (it falls back silently in dev). Check `http://<API_URL>/health` from the same device. Restart Expo with `-c` after `.env` edits. |
| Phone: "Unable to reach the VertiFarm server" | Wrong IP, phone on another network, backend bound to 127.0.0.1, or the firewall blocks port 8000 or the network is marked Public. |
| Email login: "Email sign-in is not available on this server" (403) | `ALLOW_DEV_AUTH` is not `true` in `backend\.env`. |
| Google sign-in fails | The client IDs are missing or do not match. Set them in the root `.env` (`EXPO_PUBLIC_GOOGLE_*`) and in `backend\.env` (`GOOGLE_*`). The web origin must be `http://localhost:8081`. |
| WebSocket closes immediately (code 1008) | `?token=` is missing or invalid on `/api/v1/telemetry/ws`. |
| Ingest returns `401` / `404` / `422` | Wrong `X-Device-Key` / sensor not paired / invalid metric, value out of range or duplicate reading. |
| MQTT readings never appear | Known gap (`MQTT_TOPIC_PREFIX`), see section 6. Also check `MQTT_ENABLED=true` and that the broker is on port 1883. |
| Claude app's Preview/`start` (from `.claude/launch.json`) exits with `Port 8081 is being used` or never opens port 3000 | That entry runs `npm run start` and waits on port 3000, but Expo uses 8081 and cannot answer its "use another port?" question there. Start Expo from a terminal as in the Quick start, or change the entry to run `cmd /c "set CI=false&& npx expo start --web --port 8082"` with `"port": 8082`. |
| Port 8081 busy | `npx expo start --port 8082` (8082 is already in the CORS list and the Google redirect list in `.env.example`). |
| `pytest`: `httpx` not installed | `pip install httpx` |

## Known gaps

1. `MQTT_TOPIC_PREFIX` is missing from `Settings`, so MQTT ingestion fails after the broker connects (`backend/app/services/mqtt_service.py:404`).
2. There is no persistent DB: Supabase and Postgres are declared in config but unused.
3. There is no STM32 or ESP32 firmware, and no ESP32-CAM upload path. `/ai/camera/capture` is a stub.
4. MQTT has no per-device authentication, unlike HTTP ingest, which uses `X-Device-Key`.
5. `requirements.txt` lists `httpx2`, but Starlette's `TestClient` imports `httpx`.
