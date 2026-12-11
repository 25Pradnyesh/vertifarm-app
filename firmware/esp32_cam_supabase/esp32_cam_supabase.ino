#include <Arduino.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <time.h>
#include "esp_camera.h"
#include "secrets.h"

const char* ROOT_CA = R"PEM(
-----BEGIN CERTIFICATE-----
MIICCTCCAY6gAwIBAgINAgPlwGjvYxqccpBQUjAKBggqhkjOPQQDAzBHMQswCQYD
VQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2VzIExMQzEUMBIG
A1UEAxMLR1RTIFJvb3QgUjQwHhcNMTYwNjIyMDAwMDAwWhcNMzYwNjIyMDAwMDAw
WjBHMQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2Vz
IExMQzEUMBIGA1UEAxMLR1RTIFJvb3QgUjQwdjAQBgcqhkjOPQIBBgUrgQQAIgNi
AATzdHOnaItgrkO4NcWBMHtLSZ37wWHO5t5GvWvVYRg1rkDdc/eJkTBa6zzuhXyi
QHY7qca4R9gq55KRanPpsXI5nymfopjTX15YhmUPoYRlBtHci8nHc8iMai/lxKvR
HYqjQjBAMA4GA1UdDwEB/wQEAwIBhjAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQW
BBSATNbrdP9JNqPV2Py1PsVq8JQdjDAKBggqhkjOPQQDAwNpADBmAjEA6ED/g94D
9J+uHXqnLrmvT/aDHQ4thQEd0dlq7A/Cr8deVl5c1RxYIigL9zC2L7F8AjEA8GE8
p/SgguMh1YQdc4acLa/KNJvxn7kjNuK8YAOdgLOaVsjh4rsUecrNIdSUtUlD
-----END CERTIFICATE-----
)PEM";

constexpr unsigned long captureInterval = 10000;
constexpr uint16_t uploadTimeoutMs = 30000;

unsigned long lastCaptureAt;
WiFiClientSecure client;
HTTPClient https;

bool initializeCamera() {
  camera_config_t config = {};

  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = 5;
  config.pin_d1 = 18;
  config.pin_d2 = 19;
  config.pin_d3 = 21;
  config.pin_d4 = 36;
  config.pin_d5 = 39;
  config.pin_d6 = 34;
  config.pin_d7 = 35;
  config.pin_xclk = 0;
  config.pin_pclk = 22;
  config.pin_vsync = 25;
  config.pin_href = 23;
  config.pin_sccb_sda = 26;
  config.pin_sccb_scl = 27;
  config.pin_pwdn = 32;
  config.pin_reset = -1;

  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;
  config.frame_size = FRAMESIZE_VGA;
  config.jpeg_quality = 12;
  config.fb_count = 1;
  config.fb_location = psramFound() ? CAMERA_FB_IN_PSRAM : CAMERA_FB_IN_DRAM;

  const esp_err_t result = esp_camera_init(&config);
  if (result != ESP_OK) {
    Serial.printf("Camera initialization failed: 0x%x\n", static_cast<unsigned int>(result));
    return false;
  }

  sensor_t* sensor = esp_camera_sensor_get();
  if (sensor != nullptr) {
    sensor->set_vflip(sensor, 1);
    sensor->set_hmirror(sensor, 1);
  }
  return true;
}

bool connectWiFi() {
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.println("Connecting to Wi-Fi...");

  for (int attempts = 0; WiFi.status() != WL_CONNECTED && attempts < 60; ++attempts) {
    delay(500);
  }
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Wi-Fi connection failed.");
    return false;
  }
  return true;
}

bool synchronizeTime() {
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  struct tm timeInfo;
  if (!getLocalTime(&timeInfo, 15000)) {
    Serial.println("Time synchronization failed.");
    return false;
  }
  return true;
}

void uploadFrame(const camera_fb_t& frame) {
  const unsigned long startedAt = millis();
  if (!https.begin(client, SERVER_URL)) {
    Serial.printf("HTTPS initialization failed after %lu ms.\n", millis() - startedAt);
    return;
  }

  https.addHeader("Content-Type", "image/jpeg");
  https.addHeader("x-camera-token", CAMERA_TOKEN);
  const int status = https.POST(frame.buf, frame.len);
  if (status > 0) {
    // Consume the response body so the connection can be reused.
    https.getString();
  } else {
    Serial.println(HTTPClient::errorToString(status));
  }
  https.end();
  Serial.printf("Supabase upload: HTTP %d in %lu ms\n", status, millis() - startedAt);
}

void setup() {
  Serial.begin(115200);
  delay(2000);

  if (!initializeCamera()) {
    while (true) {
      delay(1000);
    }
  }

  WiFi.mode(WIFI_STA);
  client.setCACert(ROOT_CA);
  https.setTimeout(uploadTimeoutMs);
  https.setReuse(true);
  lastCaptureAt = millis() - captureInterval;
}

void loop() {
  if (millis() - lastCaptureAt < captureInterval) {
    delay(20);
    return;
  }
  if (WiFi.status() != WL_CONNECTED && !connectWiFi()) {
    delay(5000);
    return;
  }
  if (time(nullptr) < 1700000000 && !synchronizeTime()) {
    delay(5000);
    return;
  }

  lastCaptureAt = millis();
  // Return the single queued buffer and wait for a fresh frame.
  camera_fb_t* frame = esp_camera_fb_get();
  if (frame != nullptr) {
    esp_camera_fb_return(frame);
    frame = esp_camera_fb_get();
  }
  if (frame == nullptr) {
    Serial.println("Image capture failed.");
    return;
  }

  Serial.printf("Captured JPEG: %u bytes\n", static_cast<unsigned int>(frame->len));
  uploadFrame(*frame);
  esp_camera_fb_return(frame);
}
