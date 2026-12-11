# Hardware Integration Plan: ESP32 sensors + ESP32-CAM → VertiFarm

Source material: `ESP32 CODE/Smart_Farming_ESP32_Circuit_Connections.pdf` (sensor wiring) and
`ESP32 CODE/esp32_cam.zip` (camera firmware). The sensor firmware itself was NOT included; only its pin map.

## Current gap

| Piece | Friend's version | VertiFarm backend expects |
|---|---|---|
| Sensor board | Uploads to Firebase RTDB | `POST /api/v1/telemetry/ingest` with `X-Device-Key` (or MQTT `vertifarm/{farm}/{sensor}/telemetry`) |
| ESP32-CAM | Uploads JPEG to a Supabase edge function | No upload endpoint yet. `/camera/status` returns mock, `/camera/capture` is a stub |

Decision: both boards talk **HTTP to FastAPI**. No MQTT broker to install.

## Time estimate (beginner hardware, AI writing the code)

| Track | Code | Wiring + flashing + calibration | Total |
|---|---|---|---|
| Sensors live in app | 0.5 day | 1 day | ~1.5 days |
| Camera → diagnosis in app | 1 day | 0.5 day | ~1.5 days |
| Both, run in parallel | | | **2–3 days**, plus parts delivery |

## Work split

**Codex (most of the code)** — use the highest model your Codex plan offers.
1. C1: Backend camera upload endpoint (prompt below).
2. C2: Sensor board firmware (prompt below).
3. C3: Retarget ESP32-CAM firmware to the backend (prompt below).

**Claude**
1. App: show the real latest camera image and diagnosis on `app/ai/camera-feed` (replace mock).
2. Device provisioning: register sensors and camera, print each `X-Device-Key`.
3. Review every Codex diff, run `pytest`, `npx tsc --noEmit`, `git diff --check`.
4. Guide you through first power-on over serial monitor.

Order: C1 first (C3 and Claude's app work depend on it). C2 runs in parallel with C1.

### Codex prompt C1: camera upload endpoint
```
Repo D:\farm-app, read AGENTS.md first and obey it (no git commits).
In backend/, add POST /api/v1/camera/upload for an ESP32-CAM.
- Body: raw image/jpeg bytes (Content-Type: image/jpeg). Headers: X-Device-Key, X-Camera-Id.
- Auth: reuse require_device_key(camera_id, key) from app/api/deps.py. Camera must be a registered sensor (sensor_service.get_registered_farm_id).
- Validate with validate_image_payload in app/api/v1/endpoints/scans.py.
- Save to a local uploads dir (configurable in app/core/config.py, gitignored), serve via a static route.
- Run the existing ai_service diagnosis off the event loop (run_in_threadpool, as scans.py does) and store the AIScan.
- Update db.camera_captures so GET /camera/status returns the real latest image URL and timestamp.
- Add pytest tests: good upload, bad key 401, non-image 400, oversize 413.
Run pytest in backend/ and report results.
```

### Codex prompt C2: sensor firmware
```
Repo D:\farm-app, read AGENTS.md. Create firmware/sensor_node/sensor_node.ino (Arduino, ESP32 DevKit V1).
Pins: DHT11 GPIO4, TDS AO GPIO35, pH Po GPIO34 (through 10k/20k divider, so Po = Vpin * 1.5),
soil AO GPIO32 with power on GPIO25 (pulse HIGH 50 ms per read), relay IN GPIO26 active-HIGH.
Logic: read every 10 s, median of 15 ADC samples, soil % from dry=3600 wet=1500,
TDS with temperature compensation (DFRobot formula, K=0.87), pH = 7 + (2.5 - Po) * 3.5 (calibration constants at top).
Pump hysteresis: ON < 45 %, OFF > 70 %, plus a 60 s max run time safety cutoff.
Send each metric via HTTP POST to http://<BACKEND_HOST>:8000/api/v1/telemetry/ingest,
JSON {sensorId, metric, value, unit, sequenceNumber}, header X-Device-Key.
Metrics: temperature, humidity, soilMoisture, ph, tds. One sensorId per metric, defined at top.
WiFi SSID/password/backend host/device keys go in secrets.h; commit only secrets.example.h; add secrets.h to .gitignore.
Reconnect WiFi on drop; never block the loop forever. Print every reading to Serial at 115200.
```

### Codex prompt C3: camera firmware
```
Repo D:\farm-app, read AGENTS.md. Create firmware/camera_node/camera_node.ino from
"ESP32 CODE/esp32_cam.zip" (AI-Thinker ESP32-CAM pin map is already correct; keep it).
Change upload target to http://<BACKEND_HOST>:8000/api/v1/camera/upload (plain HTTP on LAN, drop root CA),
headers X-Device-Key and X-Camera-Id, Content-Type image/jpeg. Capture every 60 s.
Move SSID, password, host, camera id, key to secrets.h (gitignored) + secrets.example.h.
Remove the hardcoded WiFi password, Supabase URL and camera token from the new file.
Turn the flash LED (GPIO4) on 150 ms before capture if a FLASH flag is set.
```

## Parts list (buy what you lack)

| Item | Qty | Why |
|---|---|---|
| ESP32 DevKit V1 (30-pin, CP2102) | 1 | Sensor brain |
| ESP32-CAM (AI-Thinker, OV2640) + ESP32-CAM-MB USB programmer board | 1 | Camera. The MB board lets you flash over USB; without it you need an FTDI adapter |
| DHT11 module (3-pin, has pull-up) | 1 | Temp + humidity |
| Analog TDS sensor v1.0 + probe | 1 | Water ppm |
| PH-4502C module + BNC pH probe | 1 | pH |
| pH buffer powder/solution pH 4.00 and 7.00 | 1 set | pH calibration (mandatory) |
| Capacitive or resistive soil moisture sensor + LM393 board | 1 | Soil % |
| 1-channel 5 V relay module, active-HIGH, **with optocoupler** | 1 | Pump switch |
| 5–12 V DC submersible pump + matching DC adapter | 1 | Irrigation |
| 1N4007 diode | 1 | Pump kickback protection |
| Resistors 10 kΩ and 20 kΩ (or 2×10 kΩ in series) | 1 each | pH signal divider |
| Breadboard (830 point) + jumper wires M-M, M-F | 1 + 40 each | Prototyping |
| Good USB data cables (micro-USB) | 2 | Charging-only cables will not flash |
| 5 V 2 A USB adapter | 2 | ESP32-CAM browns out on weak USB ports |
| Multimeter | 1 | Check 3.3 V/5 V rails and pH 2.5 V offset |
| Optional: BH1750 light sensor | 1 | App has a "light" metric; no light sensor in current kit. Wire SDA→GPIO21, SCL→GPIO22, VCC→3V3, GND→GND |

Software on the PC: Arduino IDE 2, ESP32 board package (Espressif), libraries "DHT sensor library" + "Adafruit Unified Sensor",
CP2102 USB driver (Silicon Labs).

## Wiring: sensor board (ESP32 DevKit V1)

Rule 1: **unplug USB while wiring.** Rule 2: every GND joins one common GND rail on the breadboard.
Rule 3: the pump's power never touches the ESP32.

Put the ESP32 across the breadboard centre gap. Run the ESP32 **3V3** pin to one + rail (call it 3V3 rail),
**VIN** to the other + rail (5V rail, live only while USB is plugged in), **GND** to both − rails.

| Module pin | Goes to | Notes |
|---|---|---|
| DHT11 + | 3V3 rail | |
| DHT11 OUT | GPIO 4 (labelled D4) | |
| DHT11 − | GND rail | |
| TDS + | 3V3 rail | |
| TDS − | GND rail | |
| TDS A | GPIO 35 (D35) | Probe goes in water, not soil |
| PH-4502C V+ | 5V rail (VIN) | Needs 5 V |
| PH-4502C G (both G pins if two) | GND rail | |
| PH-4502C Po | 10 kΩ → GPIO 34 (D34), and 20 kΩ from GPIO 34 → GND | **Required.** Po can reach ~4 V; raw >3.3 V damages the ESP32 |
| PH-4502C Do, To | not connected | |
| Soil VCC | GPIO 25 (D25) | Firmware powers it only while reading |
| Soil GND | GND rail | |
| Soil AO | GPIO 32 (D32) | DO not connected |
| Relay DC+ / VCC | 5V rail (VIN) | |
| Relay DC− / GND | GND rail | |
| Relay IN | GPIO 26 (D26) | Many 5 V relays trigger unreliably from 3.3 V. If clicking fails, buy a "3.3V trigger" relay |

Pump circuit (separate loop, screw terminals on relay):

| From | To |
|---|---|
| Pump adapter + | Relay COM |
| Relay NO | Pump + (red) |
| Pump − (black) | Pump adapter − |
| Relay NC | nothing |
| 1N4007 | across pump terminals, **stripe to Pump +** |

Why these pins: GPIO 32/34/35 are ADC1; ADC2 pins stop working when WiFi is on.

### Calibration (do once)
1. pH: disconnect divider, put probe in pH 7.00 buffer, turn the pot nearest the BNC until Po = 2.50 V on the multimeter.
   Then pH 4.00 buffer: note Po; slope = 3.0 / (2.5 − Po). Put slope in firmware constant.
   With the divider fitted, GPIO 34 will read ~1.67 V at pH 7; firmware multiplies by 1.5.
2. Soil: read raw value in dry air (≈3600) and in a glass of water (≈1500); put both in firmware.
3. TDS: dip in a known solution (e.g. 342 ppm calibration liquid) and adjust K (default 0.87).

## Wiring: ESP32-CAM (AI-Thinker)

Camera module is already on the board; the firmware pin map (D0=5 … PWDN=32, XCLK=0, SDA=26, SCL=27) matches AI-Thinker.
No sensor wiring needed.

- With ESP32-CAM-MB: press the CAM onto the MB board, plug USB, flash. If upload hangs on "Connecting…", hold IO0, tap RST, release IO0.
- With FTDI instead: FTDI 5V→5V, GND→GND, TX→U0R, RX→U0T, jumper IO0→GND while flashing, remove jumper and press RST to run.
- Arduino IDE board: "AI Thinker ESP32-CAM", Partition "Huge APP", PSRAM enabled.
- Power from a 5 V 2 A adapter, not a laptop port, or it resets during WiFi upload ("Brownout detector was triggered").

## Network setup (both boards)
1. Laptop and boards on the same **2.4 GHz** WiFi (ESP32 cannot join 5 GHz).
2. Run backend on all interfaces: `uvicorn app.main:app --host 0.0.0.0 --port 8000`.
3. Find laptop IP with `ipconfig` (IPv4 Address); that is `BACKEND_HOST`.
4. Allow port 8000 through Windows Firewall (Private network).
5. Register each sensor/camera in the app (Add Sensor), then put its device key in `secrets.h`.

## Security notes
- `ESP32 CODE/esp32_cam.zip` contains a WiFi password, a camera token and a Supabase project URL in plain text.
  The folder is untracked; keep it out of git (add `ESP32 CODE/` to `.gitignore`) and ask your friend to rotate that token.
- Production `DEVICE_SECRET` must be set in backend `.env`, not the dev default.
