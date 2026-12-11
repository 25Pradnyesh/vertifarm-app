# VertiFarm camera node

The AI-Thinker ESP32-CAM captures a VGA JPEG every 60 seconds and sends it as the request body to `http://<BACKEND_HOST>:8000/api/v1/camera/upload`. Use a trusted LAN that can reach the backend on port 8000. The upload sends the device key over plain HTTP.

## Configure

1. If `secrets.h` is missing, copy `secrets.example.h` to `secrets.h` beside `camera_node.ino`. Set `WIFI_SSID` and `WIFI_PASSWORD` for your 2.4 GHz Wi-Fi.
2. Set `BACKEND_HOST` to the backend's LAN IP or hostname. Enter the host alone.
3. Set `CAMERA_ID` to the exact registered sensor ID and `DEVICE_KEY` to that sensor's device key. The sketch sends these as `X-Camera-Id` and `X-Device-Key`, respectively.
4. Set `FLASH = true` to turn on the GPIO4 flash LED 150 ms before capture. `secrets.h` is gitignored.

## Flash with an FT232R USB-UART adapter

Connect the adapter to the ESP32-CAM. From the repository root, list ports and use the adapter's COM port in the flash command. Replace `COM3` with your port.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\firmware\flash.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\firmware\flash.ps1 -Sketch camera_node -Port COM3
```

When prompted, jumper IO0 to GND, press RST, then press Enter in PowerShell. After flashing, remove the jumper and press RST. The script opens the serial monitor at 115200 baud. The first capture is due 60 seconds after startup. An upload result from `200` to `299` indicates success. If the camera reports a Wi-Fi disconnect, the next scheduled capture can upload after Wi-Fi reconnects.

To check the camera and Wi-Fi with Espressif's CameraWebServer example, copy `firmware/smoke_test/secrets.example.h` to `firmware/smoke_test/secrets.h` and set your 2.4 GHz Wi-Fi credentials. Run the same flash command with `-Sketch smoke_test` and open the URL printed in the serial monitor.
