# Arquitectura

```mermaid
flowchart LR
  subgraph Equipo["Equipo del usuario"]
    UI["Interfaz<br/>vista 3D, preparación, HMI"]
    PY["Python aislado"]
    SRV["Servidor local<br/>sesión y validación"]
    HILO["Hilo de geometría<br/>leer, reparar, laminar"]
    TWIN["Núcleo del gemelo<br/>estado, límites, alarmas"]
    SIM["Simulador"]
    DAT[("Carpeta de datos")]
  end
  UI <-->|WebSocket y HTTP local| SRV
  UI --- PY
  SRV --> HILO
  SRV <--> TWIN
  TWIN <--> SIM
  TWIN --> DAT
  TWIN <-->|ROS 2, MQTT, OPC UA, Modbus TCP| CTRL["Controlador de la máquina"]
  SRV -.->|solo si el usuario lo pide| GH["GitHub: galería y versiones"]
```

| Archivo (`app/`) | Función |
|---|---|
| `main.js` | Ventana de escritorio y sus restricciones |
| `backend/server.js` | Acceso, API y WebSocket |
| `backend/core.js` | Estado, comandos, indicadores, alarmas e historial |
| `backend/config.js` | Validación y cifrado de la configuración |
| `backend/malla.js`, `malla-hilo.js` | Lectura, reparación, orientación y escala |
| `backend/slicer.js`, `gcode.js` | Laminado, análisis y diagnóstico de G-code |
| `backend/colisiones.js` | Choques, consignas y modelo térmico por capa |
| `backend/trazabilidad.js` | Huella, firma e informe |
| `backend/proyecto.js`, `galeria.js` | Proyectos, publicación y catálogo |
| `backend/drivers/` | Protocolos hacia el controlador |
| `web/` | Interfaz |

El contrato de datos con la máquina está en [INTERFAZ.md](INTERFAZ.md).

## Modelo térmico por capa

Una sola masa que gana calor con el arco y lo pierde hacia el ambiente:

$$\frac{dT}{dt} = \frac{\eta V I}{m\,c_p} - \frac{T - T_a}{\tau}, \qquad I \approx 30 + 31\,v_{alambre}$$

Los valores de fábrica no están calibrados. Sirve para comparar tiempos de espera, no para predecir la temperatura de una pieza.
