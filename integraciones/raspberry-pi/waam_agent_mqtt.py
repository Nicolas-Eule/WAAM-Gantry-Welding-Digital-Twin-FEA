#!/usr/bin/env python3
"""Agente de referencia para la Raspberry Pi 5: puente MQTT entre DT-WAAM y el control de movimiento.

Contrato (ver docs/INTERFAZ.md):
  waam/cmd   <- comandos JSON del gemelo: move, jog, home, arc, set, stop, estop, reset
  waam/state -> telemetría JSON a 10 Hz: x, y, z [mm], status, arc, busy, homed, V, I, wfs, gas, temp, line

La clase Ejes simula el movimiento para poder probar la comunicación sin hardware. Para la máquina real,
reemplace los métodos marcados con HARDWARE por las llamadas a sus drivers (paso/dirección, finales de
carrera, relé de la fuente de soldadura, lectura de sensores).

Uso:  pip install paho-mqtt   ;   python3 waam_agent_mqtt.py --broker 192.168.10.1
"""
import argparse, json, math, time
import paho.mqtt.client as mqtt

LIMITES = {"x": (0, 720, 25.0), "y": (0, 650, 25.0), "z": (0, 200, 25.0)}   # min, max [mm], vmax [mm/s]. Ajuste a su máquina


class Ejes:
    def __init__(self):
        self.pos = {"x": 0.0, "y": 0.0, "z": 0.0}
        self.cola = []                      # objetivos pendientes: (x, y, z, avance mm/min)
        self.arco = False; self.homed = False; self.status = "IDLE"; self.linea = 0
        self.set_v = 20.0; self.set_wfs = 4.5

    # ---------------- HARDWARE: reemplazar por drivers reales ----------------
    def paso(self, dt):
        """Avanza el movimiento dt segundos. Aquí va el generador de pasos real."""
        while dt > 0 and self.cola:
            x, y, z, f = self.cola[0]
            d = {"x": x - self.pos["x"], "y": y - self.pos["y"], "z": z - self.pos["z"]}
            dist = math.sqrt(sum(v * v for v in d.values()))
            if dist < 1e-6:
                self.cola.pop(0); continue
            v = f / 60.0
            for a in d:                      # respeta la velocidad admisible de cada eje
                c = abs(d[a]) / dist
                if c > 1e-9: v = min(v, LIMITES[a][2] / c)
            k = min(1.0, v * dt / dist)
            for a in d: self.pos[a] += d[a] * k
            if k >= 1.0: dt -= dist / v; self.cola.pop(0)
            else: dt = 0

    def set_arco(self, on):
        """Activa o desactiva la fuente de soldadura (relé del gatillo de la pistola MIG)."""
        self.arco = bool(on)

    def leer_proceso(self):
        """Devuelve V, I, velocidad de alambre, gas y temperatura. Aquí van los sensores reales."""
        if not self.arco: return 0.0, 0.0, 0.0, 0.0, None
        return self.set_v, 30 + 31 * self.set_wfs, self.set_wfs, 15.0, None
    # --------------------------------------------------------------------------

    def comando(self, c):
        k = c.get("cmd")
        if self.status == "ESTOP" and k != "reset": return
        fin = self.cola[-1] if self.cola else (self.pos["x"], self.pos["y"], self.pos["z"], 600)
        lim = lambda a, v: max(LIMITES[a][0], min(LIMITES[a][1], v))
        if k == "move":
            if "arc" in c: self.set_arco(c["arc"])
            self.cola.append((lim("x", c.get("x", fin[0])), lim("y", c.get("y", fin[1])), lim("z", c.get("z", fin[2])), c.get("f", 600)))
        elif k == "jog":
            t = {"x": fin[0], "y": fin[1], "z": fin[2]}; t[c["axis"]] = lim(c["axis"], t[c["axis"]] + c["dist"])
            self.cola.append((t["x"], t["y"], t["z"], c.get("f", 600)))
        elif k == "home":
            self.cola = [(self.pos["x"], self.pos["y"], LIMITES["z"][1], 1500), (0, 0, LIMITES["z"][1], 1500)]; self.homed = True
        elif k == "arc": self.set_arco(c.get("on"))
        elif k == "set":
            self.set_v = c.get("V", self.set_v) or self.set_v; self.set_wfs = c.get("wfs", self.set_wfs) or self.set_wfs
        elif k in ("stop", "pause"): self.cola = []; self.set_arco(False)
        elif k == "estop": self.cola = []; self.set_arco(False); self.status = "ESTOP"
        elif k == "reset": self.status = "IDLE"

    def estado(self):
        v, i, wfs, gas, temp = self.leer_proceso()
        e = {**{a: round(p, 3) for a, p in self.pos.items()}, "status": self.status, "arc": self.arco, "busy": bool(self.cola),
             "homed": self.homed, "V": v, "I": i, "wfs": wfs, "gas": gas, "line": self.linea}
        if temp is not None: e["temp"] = temp
        return e


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--broker", default="localhost"); ap.add_argument("--port", type=int, default=1883)
    ap.add_argument("--base", default="waam"); ap.add_argument("--segundos", type=float, default=0, help="termina tras N s (pruebas)")
    a = ap.parse_args(); ejes = Ejes()
    cli = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="waam-rpi")
    cli.on_connect = lambda c, u, f, rc, p=None: c.subscribe(f"{a.base}/cmd", qos=1)
    def on_msg(c, u, m):
        try: ejes.comando(json.loads(m.payload))
        except Exception as e: print("comando inválido:", e)
    cli.on_message = on_msg
    cli.will_set(f"{a.base}/state", json.dumps({"status": "ALARM"}))     # si la Pi se cae, el gemelo lo ve
    cli.connect(a.broker, a.port, keepalive=10); cli.loop_start()
    t0 = t = time.monotonic(); n = 0
    while not a.segundos or time.monotonic() - t0 < a.segundos:
        time.sleep(0.01); now = time.monotonic(); ejes.paso(now - t); t = now; n += 1
        if n % 10 == 0: cli.publish(f"{a.base}/state", json.dumps(ejes.estado()))
    cli.loop_stop()


if __name__ == "__main__":
    main()
