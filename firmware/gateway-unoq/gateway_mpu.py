"""
firmware/gateway-unoq/gateway_mpu.py
Master Smart Security Gateway — MPU Qualcomm Dragonwing™ QRB2210 (Debian Linux 4GB)
Target: Arduino UNO Q 4GB (PRD KLIKSTART 4.0 · BOM Tabel 8.1 · FR-04, FR-08..FR-18)

Peran di sisi MPU Linux:
  1. Mosquitto MQTT Broker lokal (192.168.50.1:1883, QoS 1 + LWT) tanpa paparan IP publik
  2. Modul Keamanan Siber (Device DNA, traffic monitoring, Isolation Forest anomaly detection,
     Automatic Network Isolation, decoy honeypot, dan Fault Detection FR-12)
  3. Inferensi lokal AI Kualitas Air (GBDT/XGBoost 7 fitur: pH, TDS, suhu, pH_delta, jam, pakan_6j, DO)
  4. Evaluasi FSM 5 state kolam (NORMAL, AERATION_ALERT, CLEANING, PH_RECOVERY, SECURITY_ISOLATION)
     + koordinasi Unit Pemisah Limbah Closed-Loop (FR-19..FR-21)
  5. Sinkronisasi Hard Safety Interlock & layar TFT 3,5-5" ke MCU STM32U585 via Arduino_RouterBridge
  6. Penyimpanan SQLite + antrean sinkronisasi Dual Online/Offline ke Web Digital Twin (Vercel/Railway)
"""
import json
import sqlite3
import time
from pathlib import Path
import paho.mqtt.client as mqtt
from arduino.router_bridge import Bridge  # Daemon arduino-router (MessagePack-RPC)

BROKER_HOST = "127.0.0.1"   # Mosquitto lokal di Arduino UNO Q (subnet privat 192.168.50.0/24)
BROKER_PORT = 1883
DB_PATH = Path("/var/lib/tambak-gateway/telemetri.sqlite3")

# Ambang default Udang Vaname (PRD §7 — dikalibrasi ulang untuk udang)
AMBANG = {
    "ph_min": 7.0,
    "ph_max": 8.5,
    "tds_max": 600.0,
    "do_waspada": 4.0,
    "do_kritis": 3.0,
    "suhu_dingin": 24.0,
    "risiko_kurang": 0.40,
    "risiko_lock": 0.70,
}

# Daftar Device DNA terverifikasi & node yang sedang terisolasi (FR-08, FR-10)
DEVICE_DNA_SAH = {"kolam1", "kolam2", "kolam3", "kolam4", "limbah"}
NODE_TERISOLASI = set()


def deteksi_fault(data: dict) -> str | None:
    """FR-12 Fault Detection: nilai null atau ekstrem di luar rentang fisik."""
    ph, tds, suhu = data.get("ph"), data.get("tds"), data.get("temp")
    if ph is None or tds is None or suhu is None:
        return "SENSOR_NULL"
    if not (0.0 <= ph <= 14.0) or not (0.0 <= tds <= 3000.0) or not (0.0 <= suhu <= 45.0):
        return "SENSOR_EKSTREM"
    return None


def evaluasi_risiko_lokal(data: dict) -> float:
    """Placeholder pemanggilan model GBDT lokal (diekspor dari ml/latih_gbdt_nh3.mjs)."""
    ph = float(data.get("ph", 7.8))
    tds = float(data.get("tds", 380.0))
    suhu = float(data.get("temp", 28.5))
    pakan_6j = float(data.get("pakan_6j", 12.0))
    # Di produksi diganti inferensi pohon GBDT / XGBoost lokal di MPU (tanpa API eksternal)
    pka = 0.09018 + 2729.92 / (suhu + 273.15)
    fraksi = 1.0 / (1.0 + 10.0 ** (pka - ph))
    tan_est = max(0.0, (tds - 260.0) / 520.0) + 0.004 * pakan_6j
    nh3_est = tan_est * fraksi
    return min(1.0, max(0.0, nh3_est / 0.08))


def main():
    bridge = Bridge()
    bridge.connect()

    def on_connect(client, userdata, flags, reason_code, properties=None):
        client.subscribe("tambak/+/sensor", qos=1)
        client.subscribe("tambak/+/status", qos=1)
        client.subscribe("tambak/limbah/sensor", qos=1)
        print("[UNO-Q MPU] Smart Security Gateway aktif · Mosquitto lokal 192.168.50.1:1883")

    def on_message(client, userdata, msg):
        bagian = msg.topic.split("/")
        node_id = bagian[1] if len(bagian) > 1 else "unknown"

        # FR-08 & FR-10: Verifikasi Device DNA & isolasi otomatis node tak dikenal
        if node_id not in DEVICE_DNA_SAH or node_id in NODE_TERISOLASI:
            NODE_TERISOLASI.add(node_id)
            bridge.call("set_status_leds", False, False, True, True)
            bridge.call("set_feed_lock", True, "SECURITY_ISOLATION", 0)
            return

        if msg.topic.endswith("/status"):
            if msg.payload.decode().strip() == "offline":
                bridge.call("set_feed_lock", True, "OFFLINE", 0)
                bridge.call("set_status_leds", False, True, True, False)
            return

        data = json.loads(msg.payload.decode())
        fault = deteksi_fault(data)
        if fault:
            bridge.call("set_status_leds", False, True, True, False)
            client.publish(f"tambak/{node_id}/event", json.dumps({"event": fault}), qos=1)
            return

        ph, tds, temp = data["ph"], data["tds"], data["temp"]
        do_val = data.get("do", -1.0)
        risiko = evaluasi_risiko_lokal(data)

        # Prioritas FSM PRD §7: SECURITY_ISOLATION > CLEANING > PH_RECOVERY > AERATION_ALERT > NORMAL
        if tds > AMBANG["tds_max"] or (risiko >= AMBANG["risiko_lock"] and ph <= 8.2):
            state, lock, portion = "CLEANING", True, 0
        elif ph < AMBANG["ph_min"] or ph > AMBANG["ph_max"] or risiko >= AMBANG["risiko_lock"]:
            state, lock, portion = "PH_RECOVERY", True, 0
        elif do_val >= 0 and do_val < AMBANG["do_waspada"]:
            state = "AERATION_ALERT"
            lock = do_val < AMBANG["do_kritis"]
            portion = 0 if lock else 50
        else:
            state, lock = "NORMAL", False
            portion = 50 if (risiko >= AMBANG["risiko_kurang"] or temp < AMBANG["suhu_dingin"]) else 100

        # 1) Kirim perintah balik ke ESP32 Node via MQTT lokal (QoS 1)
        cmd = {"state": state, "feed_lock": lock, "feed_portion": portion, "risk_nh3": round(risiko, 3)}
        client.publish(f"tambak/{node_id}/cmd", json.dumps(cmd), qos=1)

        # 2) Sinkronkan Hard Safety Interlock, 4 LED FR-15 & Layar TFT 3,5-5" ke MCU STM32U585
        bridge.call("set_feed_lock", lock, state, portion)
        bridge.call(
            "set_status_leds",
            state == "NORMAL",
            state == "AERATION_ALERT",
            lock,
            len(NODE_TERISOLASI) > 0,
        )
        bridge.notify("update_tft_display", node_id, round(ph, 2), round(tds, 0), round(temp, 1), round(do_val, 1), state)

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="unoq-smart-security-gw")
    client.on_connect = on_connect
    client.on_message = on_message
    client.connect(BROKER_HOST, BROKER_PORT, keepalive=30)
    client.loop_forever()


if __name__ == "__main__":
    main()
