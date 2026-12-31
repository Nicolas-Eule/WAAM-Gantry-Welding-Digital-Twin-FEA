#!/usr/bin/env python3
"""Nodo ROS 2 de referencia para la Raspberry Pi 5 (no probado en hardware: úselo como punto de partida).

Publica  /waam/state   (std_msgs/String, JSON con el mismo contrato que MQTT)
         /joint_states (sensor_msgs/JointState, ejes en metros: eje_x, eje_y, eje_z)
Escucha  /waam/cmd     (std_msgs/String, comandos JSON del gemelo)

El gemelo se conecta por rosbridge (WebSocket), así el PC no necesita ROS instalado:
    sudo apt install ros-jazzy-rosbridge-server
    ros2 launch rosbridge_server rosbridge_websocket_launch.xml      # puerto 9090
    python3 waam_bridge_ros2.py
"""
import json
import rclpy
from rclpy.node import Node
from std_msgs.msg import String
from sensor_msgs.msg import JointState
from waam_agent_mqtt import Ejes          # misma lógica de ejes; reemplace allí los métodos HARDWARE


class Puente(Node):
    def __init__(self):
        super().__init__("waam_bridge")
        self.ejes = Ejes()
        self.pub_state = self.create_publisher(String, "/waam/state", 10)
        self.pub_joint = self.create_publisher(JointState, "/joint_states", 10)
        self.create_subscription(String, "/waam/cmd", self.on_cmd, 10)
        self.create_timer(0.01, self.ciclo); self.n = 0

    def on_cmd(self, msg):
        try: self.ejes.comando(json.loads(msg.data))
        except Exception as e: self.get_logger().warn(f"comando inválido: {e}")

    def ciclo(self):
        self.ejes.paso(0.01); self.n += 1
        if self.n % 10: return
        self.pub_state.publish(String(data=json.dumps(self.ejes.estado())))
        js = JointState(); js.header.stamp = self.get_clock().now().to_msg()
        js.name = ["eje_x", "eje_y", "eje_z"]; js.position = [self.ejes.pos[a] / 1000.0 for a in ("x", "y", "z")]
        self.pub_joint.publish(js)


def main():
    rclpy.init(); rclpy.spin(Puente())


if __name__ == "__main__":
    main()
