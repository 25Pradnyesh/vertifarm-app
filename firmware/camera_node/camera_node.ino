#include <Arduino.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include "esp_camera.h"
#include "secrets.h"

constexpr uint8_t flashPin = 4;
constexpr uint32_t flashWarmupMs = 150;
constexpr uint32_t captureIntervalMs = 10000;

bool cameraReady = false;
uint32_t lastCaptureAt = 0;

bool initCamera() {
  camera_config_t config = {};
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;

  // AI-Thinker ESP32-CAM pin map from the original sketch.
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
  config.fb_location = CAMERA_FB_IN_PSRAM;
  config.grab_mode = CAMERA_GRAB_WHEN_EMPTY;

  const esp_err_t result = esp_camera_init(&config);
  if (result != ESP_OK) {
    Serial.printf("Camera initialization failed (0x%x)\n", static_cast<unsigned int>(result));
  }
  return result == ESP_OK;
}

camera_fb_t* captureFrame() {
  if (FLASH) {
    digitalWrite(flashPin, HIGH);
    delay(flashWarmupMs);
  }

  // Free the single queued buffer so the next frame is captured now.
  camera_fb_t* frame = esp_camera_fb_get();
  if (frame != nullptr) {
    esp_camera_fb_return(frame);
    frame = esp_camera_fb_get();
  }

  if (FLASH) {
    digitalWrite(flashPin, LOW);
  }
  return frame;
}

void uploadFrame(const camera_fb_t& frame) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Wi-Fi disconnected. Skipping upload and reconnecting.");
    WiFi.reconnect();
    return;
  }

  WiFiClient client;
  HTTPClient http;
  const String url = String("http://") + BACKEND_HOST + ":8000/api/v1/camera/upload";
  if (!http.begin(client, url)) {
    Serial.println("Could not initialize camera upload.");
    return;
  }

  http.addHeader("X-Device-Key", DEVICE_KEY);
  http.addHeader("X-Camera-Id", CAMERA_ID);
  http.addHeader("Content-Type", "image/jpeg");

  const int status = http.POST(frame.buf, frame.len);
  Serial.printf("Camera upload result: %d\n", status);
  http.end();
}

void setup() {
  Serial.begin(115200);
  pinMode(flashPin, OUTPUT);
  digitalWrite(flashPin, LOW);

  cameraReady = initCamera();
  if (!cameraReady) {
    return;
  }

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lastCaptureAt = millis();
  Serial.println("Camera ready. First capture in 10 seconds.");
}

void loop() {
  const uint32_t now = millis();
  if (!cameraReady || now - lastCaptureAt < captureIntervalMs) {
    delay(20);
    return;
  }
  lastCaptureAt = now;

  camera_fb_t* frame = captureFrame();
  if (frame == nullptr) {
    Serial.println("Camera capture failed.");
    return;
  }

  uploadFrame(*frame);
  esp_camera_fb_return(frame);
}
