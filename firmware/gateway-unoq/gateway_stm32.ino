/*
 * firmware/gateway-unoq/gateway_stm32.ino
 * Firmware Real-Time MCU Master Smart Security Gateway (PRD KLIKSTART 4.0 · BOM Tabel 8.1)
 * Target: Arduino UNO Q 4GB · MCU STMicroelectronics STM32U585 (Cortex-M33 @ 160 MHz, Zephyr OS)
 *         3.3V Logic ONLY (TIDAK toleran 5V!)
 *
 * Periferal Real-Time pada Master Gateway (FR-05, FR-13..FR-15):
 *   - SPI / MIPI / Qwiic  -> Layar LCD/TFT 3,5-5 inci (upgrade dari OLED 1,3")
 *   - Onboard 8x13 Matrix -> Ikon status klaster instan (OK / AER / CLN / pH / SEC / HANG)
 *   - Pin D4 (INPUT_PU)   -> Tombol Fisik Manual Feed (Hard Safety Interlock < 200 ms)
 *   - Pin D5 (OUTPUT)     -> Buzzer Alarm 1200 Hz (300 ms)
 *   - Pin D6 (OUTPUT)     -> LED Normal (Hijau #87A646)
 *   - Pin D7 (OUTPUT)     -> LED Warning / Aerasi (Kuning/Oranye)
 *   - Pin D8 (OUTPUT)     -> LED Lockout (Merah)
 *   - Pin D9 (OUTPUT)     -> LED Security Alert (Merah Berkedip)
 *   - Pin D0/D1 (Serial1) -> Opsional jalur bench-test UART 3.3V langsung ke ESP32 TX2/RX2
 */
#include <SPI.h>
#include "Arduino_RouterBridge.h"   // Bridge MessagePack-RPC resmi Arduino UNO Q (Zephyr OS)

#define PIN_BTN_MANUAL_FEED   4     // D4 (3.3V INPUT_PULLUP) — Tombol fisik gateway
#define PIN_BUZZER_ALARM      5     // D5 (3.3V PWM) — Buzzer interlock 1200 Hz
#define PIN_LED_NORMAL        6     // D6 (3.3V) — LED Normal (Hijau)
#define PIN_LED_WARNING       7     // D7 (3.3V) — LED Warning / Aerasi (Kuning)
#define PIN_LED_LOCKOUT       8     // D8 (3.3V) — LED Lockout (Merah)
#define PIN_LED_SECURITY      9     // D9 (3.3V) — LED Security Alert (Merah Berkedip)

volatile bool feedLocked = false;
volatile bool ledNormal = true;
volatile bool ledWarning = false;
volatile bool ledLockout = false;
volatile bool ledSecurity = false;
volatile bool internetOnline = true;
float wanMbps = 18.4f;

int feedPortion = 100;
String currentState = "NORMAL";
String activeNode = "kolam1";
float lastPh = 7.80f, lastTds = 385.0f, lastTemp = 28.5f, lastDo = 6.2f;
unsigned long lastRpcMs = 0;

void terapkanLed(bool kedipFase) {
  digitalWrite(PIN_LED_NORMAL, ledNormal ? HIGH : LOW);
  digitalWrite(PIN_LED_WARNING, ledWarning ? HIGH : LOW);
  digitalWrite(PIN_LED_LOCKOUT, (ledLockout || feedLocked) ? HIGH : LOW);
  digitalWrite(PIN_LED_SECURITY, (ledSecurity && kedipFase) ? HIGH : LOW);
}

// RPC 1: Sinkronisasi kunci pakan keras dari MPU Linux
int rpcSetFeedLock(bool lock, String state, int portion) {
  feedLocked = lock;
  currentState = state;
  feedPortion = portion;
  ledLockout = lock;
  lastRpcMs = millis();
  terapkanLed(true);
  return 1;
}

// RPC 2: Sinkronisasi 4 LED status FR-15
int rpcSetStatusLeds(bool normal, bool warning, bool lockout, bool security) {
  ledNormal = normal;
  ledWarning = warning;
  ledLockout = lockout;
  ledSecurity = security;
  lastRpcMs = millis();
  terapkanLed(true);
  return 1;
}

// RPC 3: Pembaruan tampilan Layar TFT 3,5-5" adaptif (FR-13..FR-15)
void rpcUpdateTftDisplay(String nodeId, float ph, float tds, float temp, float doVal, String state) {
  activeNode = nodeId;
  lastPh = ph; lastTds = tds; lastTemp = temp; lastDo = doVal;
  currentState = state;
  lastRpcMs = millis();
  // Di hardware fisik: render layout adaptif ke TFT 3,5" (480x320) / 5" (800x480)
  // berisi grid status multi-kolam, badge FSM, status limbah, Online/Offline & Mbps.
}

// RPC 4: Status Dual Online/Offline & kecepatan WAN (Mbps)
void rpcSetNetworkStatus(bool online, float mbps) {
  internetOnline = online;
  wanMbps = mbps;
  lastRpcMs = millis();
}

void setup() {
  pinMode(PIN_BTN_MANUAL_FEED, INPUT_PULLUP);
  pinMode(PIN_BUZZER_ALARM, OUTPUT);
  pinMode(PIN_LED_NORMAL, OUTPUT);
  pinMode(PIN_LED_WARNING, OUTPUT);
  pinMode(PIN_LED_LOCKOUT, OUTPUT);
  pinMode(PIN_LED_SECURITY, OUTPUT);

  Serial1.begin(115200); // Opsional bench-test UART 3.3V (D0 RX / D1 TX)
  terapkanLed(true);

  Bridge.begin();
  Bridge.provide("set_feed_lock", rpcSetFeedLock);
  Bridge.provide("set_status_leds", rpcSetStatusLeds);
  Bridge.provide("update_tft_display", rpcUpdateTftDisplay);
  Bridge.provide("set_network_status", rpcSetNetworkStatus);
}

void loop() {
  Bridge.handle();

  // Watchdog failsafe independen: bila MPU Linux QRB2210 hang > 60 dtk, tahan kunci pakan
  bool mpuTimeout = (millis() - lastRpcMs > 60000UL) && (lastRpcMs > 0);
  if (mpuTimeout) {
    feedLocked = true;
    ledNormal = false;
    ledLockout = true;
  }

  // Kedip LED Security Alert (2 Hz) sesuai PRD §7
  bool kedipFase = ((millis() / 250UL) % 2UL) == 0UL;
  terapkanLed(kedipFase);

  // Hard Safety Interlock tombol fisik (< 200 ms, langsung di STM32U585)
  if (digitalRead(PIN_BTN_MANUAL_FEED) == LOW) {
    if (feedLocked) {
      tone(PIN_BUZZER_ALARM, 1200, 300);
      Bridge.notify("manual_feed_rejected", activeNode, currentState, mpuTimeout);
    } else {
      Bridge.notify("manual_feed_request", activeNode, feedPortion);
    }
    delay(250);
  }
}
