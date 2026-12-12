"""
gateway_unoq_python.py — Aplikasi Python Master Gateway AQUA-LOCK AI
Target: Arduino UNO Q 4GB · MPU Qualcomm Dragonwing™ QRB2210 (Debian Linux)
        4 GB LPDDR4X · 32 GB eMMC · Wi-Fi 5 (WCBN3536A) · Arduino App Lab

Alur Integrasi ESP32 Node ↔ Arduino UNO Q 4GB:
  1. ESP32 Node publish JSON sensor via Wi-Fi AP lokal → Mosquitto MQTT (1883, QoS 1)
  2. Script ini menghitung 6 fitur → inferensi XGBoost (ml/model_aqualock.json)
  3. Evaluasi FSM (NORMAL / CLEANING / PH_RECOVERY) → publish ke aqualock/kolam{n}/cmd
  4. Sinkronisasi kunci pakan ke MCU STM32U585 lewat MessagePack-RPC (arduino-router)
     menggunakan Bridge.call() agar tombol fisik & OLED tetap real-time meski Linux sibuk.
"""
import json
import time
from pathlib import Path
import paho.mqtt.client as mqtt
import xgboost as xgb
from arduino.router_bridge import Bridge  # Daemon arduino-router (MessagePack-RPC)

BROKER_HOST = "127.0.0.1"   # Mosquitto lokal di Arduino UNO Q (Wi-Fi AP: AQUA-LOCK-AP)
BROKER_PORT = 1883
MODEL_PATH = Path(__file__).resolve().parent.parent / "ml" / "model_aqualock.json"

# Profil default Udang (asumsi simulasi AQUA-LOCK AI)
AMBANG = {"ph_min": 7.0, "ph_max": 8.5, "tds_max": 600.0, "suhu_dingin": 26.0, "risiko_lock": 0.70}

booster = xgb.Booster()
booster.load_model(str(MODEL_PATH))

def evaluasi_risiko(ph: float, tds: float, suhu: float, ph_delta: float, jam: float, pakan_6j: float) -> float:
    dmat = xgb.DMatrix([[ph, tds, suhu, ph_delta, jam, pakan_6j]],
                       feature_names=["ph", "tds", "suhu", "ph_delta", "jam", "pakan_6j"])
    return float(booster.predict(dmat)[0])

def main():
    # Koneksi IPC internal: MPU Qualcomm QRB2210 ↔ MCU STM32U585 via arduino-router
    bridge = Bridge()
    bridge.connect()

    def on_connect(client, userdata, flags, reason_code, properties=None):
        client.subscribe("aqualock/+/sensor", qos=1)
        client.subscribe("aqualock/+/status", qos=1)
        print("[UNO-Q MPU] Mosquitto lokal tersambung (QoS 1)")

    def on_message(client, userdata, msg):
        kolam_id = msg.topic.split("/")[1]  # contoh: "kolam1"
        if msg.topic.endswith("/status"):
            if msg.payload.decode() == "offline":
                # LWT aktif → segera kunci pakan di STM32U585
                bridge.call("set_feed_lock", True, "OFFLINE", 0)
            return

        data = json.loads(msg.payload.decode())
        ph, tds, temp = data["ph"], data["tds"], data["temp"]
        jam = time.localtime().tm_hour + time.localtime().tm_min / 60.0
        risiko = evaluasi_risiko(ph, tds, temp, data.get("ph_delta", 0.0), jam, data.get("pakan_6j", 0.5))

        # Keputusan FSM + Safety Interlock
        if tds > AMBANG["tds_max"] or (risiko >= AMBANG["risiko_lock"] and ph <= 8.1):
            state, lock, portion = "CLEANING", True, 0
        elif ph < AMBANG["ph_min"] or ph > AMBANG["ph_max"] or risiko >= AMBANG["risiko_lock"]:
            state, lock, portion = "PH_RECOVERY", True, 0
        else:
            state, lock = "NORMAL", False
            portion = 50 if (risiko >= 0.40 or temp < AMBANG["suhu_dingin"] or tds > 450) else 100

        # 1) Kirim perintah balik ke ESP32 Node via MQTT lokal (QoS 1)
        cmd = {"state": state, "feed_lock": lock, "feed_portion": portion, "risk_nh3": round(risiko, 3)}
        client.publish(f"aqualock/{kolam_id}/cmd", json.dumps(cmd), qos=1)

        # 2) Sinkronkan hard-lock & tampilan ke MCU STM32U585 via Bridge RPC
        bridge.call("set_feed_lock", lock, state, portion)
        bridge.notify("update_oled", round(ph, 2), round(tds, 0), round(temp, 1), state)

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="unoq-master-gw")
    client.on_connect = on_connect
    client.on_message = on_message
    client.connect(BROKER_HOST, BROKER_PORT, keepalive=30)
    client.loop_forever()

if __name__ == "__main__":
    main()
