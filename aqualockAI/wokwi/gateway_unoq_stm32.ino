/*
 * gateway_unoq_stm32.ino — Firmware Real-Time MCU Master Gateway AQUA-LOCK AI
 * Target: Arduino UNO Q 4GB · MCU STMicroelectronics STM32U585 (Cortex-M33 @ 160 MHz)
 *         Arduino Core on Zephyr OS · 3.3V Logic (TIDAK toleran 5V!)
 *
 * Peran pada Integrasi Dual-Brain:
 *  - Menerima perintah sinkronisasi kunci pakan & telemetri dari MPU Qualcomm QRB2210
 *    melalui Arduino_RouterBridge (MessagePack-RPC via daemon arduino-router).
 *  - Mengendalikan periferal real-time secara deterministik (< 200 ms):
 *      • Qwiic I2C4 (3.3V)  → OLED SSD1306 1,3" (alamat 0x3C)
 *      • Onboard 8×13 LED   → Ikon status sistem (OK / LOCK / CLEAN / pH)
 *      • Pin D4 (INPUT_PU)  → Tombol Fisik Manual Feed (Hard Safety Interlock)
 *      • Pin D5 (OUTPUT)    → Buzzer Alarm 1200 Hz (300 ms)
 *      • Pin D6 (OUTPUT)    → LED Indikator LOCK Merah
 *      • Pin D0/D1 (Serial1)→ Opsional backup UART 3.3V langsung ke ESP32 TX2/RX2
 *  - FAILSAFE: Bila Debian Linux di MPU QRB2210 hang/reboot, STM32U585 tetap aktif
 *    memegang feedLocked dan menolak tombol pakan manual!
 */
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "Arduino_RouterBridge.h"   // Bridge RPC resmi Arduino UNO Q (Zephyr OS)

#define PIN_BTN_MANUAL_FEED  4      // D4 (3.3V INPUT_PULLUP) — Tombol fisik gateway
#define PIN_BUZZER_ALARM     5      // D5 (3.3V) — Buzzer interlock 1200 Hz
#define PIN_LED_HARD_LOCK    6      // D6 (3.3V) — LED indikator safety interlock

// Qwiic I2C4 3.3V onboard Arduino UNO Q untuk OLED 1,3" SSD1306
Adafruit_SSD1306 oled(128, 64, &Wire, -1);

volatile bool feedLocked = false;
int feedPortion = 100;
String currentState = "NORMAL";
float lastPh = 7.70, lastTds = 380.0, lastTemp = 28.5;
unsigned long lastRpcMs = 0;

// RPC Handler 1: Dipanggil oleh Python MPU via bridge.call("set_feed_lock", ...)
int rpcSetFeedLock(bool lock, String state, int portion) {
  feedLocked = lock;
  currentState = state;
  feedPortion = portion;
  lastRpcMs = millis();
  digitalWrite(PIN_LED_HARD_LOCK, feedLocked ? HIGH : LOW);
  return 1;
}

// RPC Handler 2: Dipanggil oleh Python MPU via bridge.notify("update_oled", ...)
void rpcUpdateOled(float ph, float tds, float temp, String state) {
  lastPh = ph; lastTds = tds; lastTemp = temp; currentState = state;
  lastRpcMs = millis();
  oled.clearDisplay();
  oled.setTextColor(WHITE);
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.printf("UNO Q GW | %s\n", currentState.c_str());
  oled.printf("pH:%.2f T:%.1fC\n", lastPh, lastTemp);
  oled.printf("TDS: %.0f ppm\n", lastTds);
  oled.printf("LOCK: %s (%d%%)\n", feedLocked ? "ACTIVE!" : "OPEN", feedPortion);
  oled.display();
}

void setup() {
  pinMode(PIN_BTN_MANUAL_FEED, INPUT_PULLUP);
  pinMode(PIN_BUZZER_ALARM, OUTPUT);
  pinMode(PIN_LED_HARD_LOCK, OUTPUT);

  // Opsional: Serial1 (D0 RX / D1 TX, 3.3V) untuk koneksi langsung bench-test ke ESP32
  Serial1.begin(115200);

  Wire.begin();  // Qwiic 3.3V I2C
  oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);

  // Inisialisasi Bridge MessagePack-RPC ke MPU Qualcomm Dragonwing QRB2210
  Bridge.begin();
  Bridge.provide("set_feed_lock", rpcSetFeedLock);
  Bridge.provide("update_oled", rpcUpdateOled);
}

void loop() {
  Bridge.handle();  // Layani panggilan RPC dari Python MPU tanpa memblokir

  // Watchdog failsafe: jika MPU Linux diam > 60 dtk, pertahankan kunci aman
  bool mpuTimeout = (millis() - lastRpcMs > 60000UL) && (lastRpcMs > 0);
  if (mpuTimeout) {
    feedLocked = true;
    digitalWrite(PIN_LED_HARD_LOCK, HIGH);
  }

  // Hard Safety Interlock tombol fisik (< 200 ms, langsung dieksekusi STM32U585)
  if (digitalRead(PIN_BTN_MANUAL_FEED) == LOW) {
    if (feedLocked) {
      tone(PIN_BUZZER_ALARM, 1200, 300);
      Bridge.notify("manual_feed_rejected", currentState, mpuTimeout);
    } else {
      Bridge.notify("manual_feed_request", feedPortion);
    }
    delay(250);
  }
}
