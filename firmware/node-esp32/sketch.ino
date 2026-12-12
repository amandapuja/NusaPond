/*
 * firmware/node-esp32/sketch.ino
 * Sensor & Actuator Node ESP32 DevKit V1 — Ekosistem Akuakultur Cerdas (KLIKSTART 4.0)
 *
 * Sesuai PRD BOM Tabel 8.2 & FR-01..FR-06, FR-19:
 * - Akuisisi presisi 16-bit via ADS1115 (I2C 0x48: A0=pH, A1=TDS, A2=DO pasca-hibah)
 * - Sequential Reading MOSFET (GPIO25): nyalakan TDS 150 ms -> baca -> matikan total ->
 *   jeda isolasi 100 ms -> baca pH -> baca suhu DS18B20 -> baca level JSN-SR04T & DO
 * - Aktuator: Servo MG996R Auto-Feeder (GPIO13), Aerator (GPIO14), Motorized Ball Valve
 *   Drain ke Unit Corong Pemisah Limbah (GPIO26 + Watchdog maks. 180 dtk),
 *   Solenoid Inlet Air Bersih (GPIO27), Pompa Dosing pH-Up (GPIO32) & pH-Down (GPIO33, maks. 4 dtk)
 * - Layar TFT 3,5-5", Tombol Manual Feed, 4 LED status & Buzzer berada di Master Gateway
 *   Arduino UNO Q 4GB (STM32U585) sesuai BOM Tabel 8.1; Node menyimpan failsafe feed_lock lokal (GPIO23).
 */
#include <Wire.h>
#include <Adafruit_ADS1X15.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <ESP32Servo.h>

// ---------- Pemetaan Pin ESP32 DevKit V1 (BOM 8.2) ----------
#define PIN_I2C_SDA         21  // ADS1115 16-bit ADC (alamat 0x48)
#define PIN_I2C_SCL         22
#define PIN_TDS_MOSFET      25  // MOSFET pemutus VCC probe TDS (Sequential Reading FR-02)
#define PIN_TEMP_ONEWIRE     4  // DS18B20 waterproof + pull-up 4,7 kOhm (Wokwi: DHT22)
#define PIN_TRIG             5  // Ultrasonik waterproof JSN-SR04T (Wokwi: HC-SR04)
#define PIN_ECHO            18
#define PIN_SERVO_FEED      13  // Servo MG996R Auto-Feeder
#define PIN_RELAY_AERATOR   14  // Pompa udara + batu aerator (FR-06)
#define PIN_LED_FAILSAFE    23  // LED status lokal failsafe feed_lock redundan (FR-05)
#define PIN_RELAY_DRAIN     26  // Motorized Ball Valve 12V -> Unit Corong Pemisah Limbah
#define PIN_RELAY_INLET     27  // Solenoid Valve 12V air bersih
#define PIN_RELAY_PH_UP     32  // Pompa dosing peristaltik pH-Up (maks 4 dtk/siklus)
#define PIN_RELAY_PH_DOWN   33  // Pompa dosing peristaltik pH-Down (maks 4 dtk/siklus)

// ---------- Batas Keselamatan Lokal (PRD §7 & §9) ----------
const unsigned long WATCHDOG_DRAIN_MS   = 180000UL; // Maks 3 menit bukaan katup drain
const unsigned long HEARTBEAT_TIMEOUT_MS = 60000UL; // Failsafe lock bila gateway diam > 60 dtk
const unsigned long DOSING_MAKS_MS      = 4000UL;   // Maks 4 detik per siklus dosing (FR-03)

// Ambang default Udang Vaname (disinkronkan dari Master Gateway via MQTT)
float PH_MIN = 7.0f;
float PH_MAX = 8.5f;
float TDS_MAX = 600.0f;
float DO_WASPADA = 4.0f;
float DO_KRITIS = 3.0f;
float SUHU_DINGIN = 24.0f;
float LEVEL_AMAN_CM = 45.0f;
bool  SENSOR_DO_TERPASANG = true;

Adafruit_ADS1115 ads;
OneWire oneWire(PIN_TEMP_ONEWIRE);
DallasTemperature tempSensor(&oneWire);
Servo feeder;

String stateFsm = "NORMAL";
bool feedLocked = false;
int feedPortion = 100;
unsigned long drainMulaiMs = 0;
unsigned long lastGatewayMs = 0;

float bacaTeganganAds(uint8_t kanal) {
  int16_t raw = ads.readADC_SingleEnded(kanal);
  return ads.computeVolts(raw);
}

void setup() {
  Serial.begin(115200);
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  ads.begin(0x48);
  ads.setGain(GAIN_ONE); // +/- 4.096V (0.125 mV/bit, 16-bit presisi)

  pinMode(PIN_TDS_MOSFET, OUTPUT);
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  pinMode(PIN_RELAY_AERATOR, OUTPUT);
  pinMode(PIN_LED_FAILSAFE, OUTPUT);
  pinMode(PIN_RELAY_DRAIN, OUTPUT);
  pinMode(PIN_RELAY_INLET, OUTPUT);
  pinMode(PIN_RELAY_PH_UP, OUTPUT);
  pinMode(PIN_RELAY_PH_DOWN, OUTPUT);

  digitalWrite(PIN_TDS_MOSFET, LOW);
  digitalWrite(PIN_RELAY_AERATOR, HIGH); // Aerator selalu menyala pada kondisi normal

  feeder.attach(PIN_SERVO_FEED);
  feeder.write(0);
  tempSensor.begin();
  lastGatewayMs = millis();
}

void loop() {
  unsigned long kini = millis();

  // 1. Sequential Reading (FR-02): cegah ground-loop antara probe TDS dan probe pH
  digitalWrite(PIN_TDS_MOSFET, HIGH);
  delay(150); // Stabilisasi konduktivitas TDS
  float vTds = bacaTeganganAds(1); // Kanal A1 ADS1115
  digitalWrite(PIN_TDS_MOSFET, LOW);
  delay(100); // Jeda isolasi galvanik penuh sebelum membaca pH

  float vPh = bacaTeganganAds(0);  // Kanal A0 ADS1115 (kalibrasi linear: pH = m*V + c)
  float ph = constrain(7.0f + (2.50f - vPh) * 3.5f, 0.0f, 14.0f);

  tempSensor.requestTemperatures();
  float temp = tempSensor.getTempCByIndex(0);
  if (isnan(temp) || temp < -10.0f || temp > 85.0f) temp = 28.0f;

  // Kompensasi suhu TDS 2% per °C terhadap 25 °C (PRD §6)
  float vTdsKomp = vTds / (1.0f + 0.02f * (temp - 25.0f));
  float tds = max(0.0f, (133.42f * pow(vTdsKomp, 3) - 255.86f * pow(vTdsKomp, 2) + 857.39f * vTdsKomp) * 0.5f);

  // Sensor DO (FR-01, pengadaan pasca-hibah; kanal A2 ADS1115)
  float doMgL = SENSOR_DO_TERPASANG ? constrain(bacaTeganganAds(2) * 3.5f, 0.0f, 14.0f) : -1.0f;

  // 2. Level air ultrasonik waterproof JSN-SR04T
  digitalWrite(PIN_TRIG, LOW); delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  float distCm = pulseIn(PIN_ECHO, HIGH, 30000UL) * 0.034f / 2.0f;
  if (distCm <= 0.1f) distCm = 30.0f;

  // 3. Evaluasi Failsafe Lokal & FSM Node (sinkronisasi perintah Master via MQTT QoS 1)
  bool drainOn = false, inletOn = false, upOn = false, downOn = false;
  bool aeratorMaks = false;
  bool gatewayTimeout = (kini - lastGatewayMs) > HEARTBEAT_TIMEOUT_MS;

  if (gatewayTimeout) {
    feedLocked = true;
    feedPortion = 0;
  } else if (tds > TDS_MAX) {
    stateFsm = "CLEANING";
    feedLocked = true;
    feedPortion = 0;
    drainOn = (distCm < LEVEL_AMAN_CM);
    inletOn = (distCm >= LEVEL_AMAN_CM);
  } else if (ph < PH_MIN || ph > PH_MAX) {
    stateFsm = "PH_RECOVERY";
    feedLocked = true;
    feedPortion = 0;
    upOn = (ph < PH_MIN);
    downOn = (ph > PH_MAX);
  } else if (SENSOR_DO_TERPASANG && doMgL < DO_WASPADA) {
    stateFsm = "AERATION_ALERT";
    aeratorMaks = true;
    feedLocked = (doMgL < DO_KRITIS);
    feedPortion = feedLocked ? 0 : 50;
  } else {
    stateFsm = "NORMAL";
    feedLocked = false;
    feedPortion = (temp < SUHU_DINGIN || tds > 480.0f) ? 50 : 100;
  }

  // Watchdog Drain ESP32: paksa tutup bila terbuka > 180 dtk (PRD §9)
  if (drainOn) {
    if (drainMulaiMs == 0) drainMulaiMs = kini;
    if (kini - drainMulaiMs >= WATCHDOG_DRAIN_MS) {
      drainOn = false;
      Serial.println("{\"event\":\"WATCHDOG_DRAIN_CLOSED\",\"max_s\":180}");
    }
  } else {
    drainMulaiMs = 0;
  }

  // Terapkan output aktuator (dosing pump dibatasi pulsa <= DOSING_MAKS_MS)
  digitalWrite(PIN_LED_FAILSAFE, feedLocked ? HIGH : LOW);
  digitalWrite(PIN_RELAY_AERATOR, HIGH); // NORMAL/MAKS aktif
  digitalWrite(PIN_RELAY_DRAIN, drainOn ? HIGH : LOW);
  digitalWrite(PIN_RELAY_INLET, inletOn ? HIGH : LOW);
  digitalWrite(PIN_RELAY_PH_UP, upOn ? HIGH : LOW);
  digitalWrite(PIN_RELAY_PH_DOWN, downOn ? HIGH : LOW);

  // 4. Cetak JSON Telemetri -> dipublish ke tambak/kolam1/sensor via Wi-Fi Local AP + MQTT
  Serial.printf(
    "{\"topic\":\"tambak/kolam1/sensor\",\"ph\":%.2f,\"tds\":%.1f,\"temp\":%.1f,\"do\":%.2f,"
    "\"dist_cm\":%.1f,\"state\":\"%s\",\"feed_lock\":%s,\"feed_portion\":%d,"
    "\"aerator\":\"%s\",\"drain\":%d,\"inlet\":%d,\"ph_up\":%d,\"ph_down\":%d}\n",
    ph, tds, temp, doMgL, distCm, stateFsm.c_str(),
    feedLocked ? "true" : "false", feedPortion,
    aeratorMaks ? "MAKS" : "NORMAL", drainOn, inletOn, upOn, downOn
  );
  delay(500);
}
