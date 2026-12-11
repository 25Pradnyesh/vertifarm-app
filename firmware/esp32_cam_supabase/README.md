# ESP32-CAM with Supabase

## Flash from Arduino IDE

1. Open `esp32_cam_supabase.ino`. Copy `secrets.example.h` to `secrets.h` if needed, then enter your Wi-Fi SSID and password, Supabase Edge Function URL, and camera token.
2. Select **AI Thinker ESP32-CAM** under **Tools > Board** and your FTDI adapter's **COM port** under **Tools > Port**.
3. Connect FTDI TX to U0R and FTDI RX to U0T using 3.3 V UART levels. Power the board through its 5 V pin and connect the grounds. Jumper ESP32-CAM **IO0 to GND** and reset the board to enter the serial bootloader. [Espressif boot mode guide](https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/boot-mode-selection.html)
4. Click **Upload**. After flashing, remove the IO0 jumper, reset the board, and open Serial Monitor at **115200 baud** to see the HTTP result and elapsed milliseconds for each upload.

The Edge Function should write each JPEG to the bucket and prefix configured in the backend. The example uses `esp32-images/camera_01`. With Storage sync configured, the backend imports new captures and the app's Leaf scan screen displays the latest one available to the signed-in farm owner.

**Storage warning.** One VGA JPEG every 10 seconds produces about 8,640 images a day and can use 300 MB or more per day at JPEG quality 12. At that rate, the Supabase Free plan's 1 GB storage allowance can fill in a few days. [Supabase Storage pricing](https://supabase.com/docs/guides/storage/pricing)
