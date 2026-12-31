# Contrato de datos y comandos de DT-WAAM

Unidades: posiciones en mm, avance en mm/min, voltaje en V, corriente en A, alambre en m/min, gas en L/min,
temperatura en °C.

## 1. Telemetría (controlador → gemelo)

Objeto JSON plano. Se pueden enviar solo los campos disponibles; el gemelo conserva el último valor de cada uno.

| Campo | Tipo | Descripción |
|---|---|---|
| `x`, `y`, `z` | número | Posición de máquina |
| `status` | texto | `IDLE`, `RUN`, `HOLD`, `ALARM`, `ESTOP`, `HOMING` |
| `arc` | booleano | Arco encendido |
| `busy` | booleano | Hay movimiento en curso o pendiente |
| `homed` | booleano | Ejes referenciados |
| `V`, `I`, `wfs`, `gas` | número | Señales de proceso |
| `temp` | número | Temperatura medida (opcional) |
| `line`, `layer` | entero | Línea y capa del programa (si el controlador interpreta G-code) |

## 2. Comandos (gemelo → controlador)

| Comando | Campos | Efecto |
|---|---|---|
| `move` | `x`, `y`, `z`, `f`, `arc` | Ir al punto con avance `f`; `arc` indica si el tramo va con arco |
| `jog` | `axis`, `dist`, `f` | Movimiento relativo de un eje |
| `home` | ninguno | Referenciar |
| `arc` | `on` | Encender o apagar el arco |
| `set` | `V`, `wfs` | Consignas de la fuente |
| `program` | `gcode`, `name` | Cargar programa (solo controladores con intérprete) |
| `start`, `pause`, `resume`, `stop`, `reset`, `estop` | ninguno | Control de ejecución |

Ejemplo: `{"cmd":"move","x":400,"y":300,"z":45,"f":130,"arc":true}`

## 2.1 Coordenadas de programa

El gemelo trabaja con programas en coordenadas de pieza (Z0 = superficie del sustrato) y un origen de pieza (G54) en
coordenadas de máquina. En modo punto a punto (PLC, Node-RED o Raspberry sin intérprete), los comandos `move` ya van en
coordenadas de máquina. Con `program` (controlador que interpreta G-code) el texto va en coordenadas de pieza y el
controlador debe tener el mismo origen.

El programa puede llevar `B` y `C` (grados) para la muñeca, `U` y `V` (grados) para la muñeca de la grata, `M64 P0` y `M65 P0` para su motor y `(SOLIDO x0 y0 z0 x1 y1 z1)` para declarar una pieza ya montada. La simulación publica además `b`, `c`, `u`, `v` y `grata`. Estos campos todavía no se envían a controladores reales.

## 3. MQTT (Raspberry Pi o Node-RED)

| Tema | Sentido | Contenido |
|---|---|---|
| `waam/state` | controlador → gemelo | Telemetría (sección 1), 10 Hz recomendado |
| `waam/cmd` | gemelo → controlador | Comandos (sección 2), QoS 1 |
| `waam/twin` | gemelo → cualquiera | Indicadores, valores derivados y alarmas activas, cada 2 s |

El prefijo `waam` se cambia con la opción `base`.

## 4. ROS 2 (rosbridge)

| Tópico | Tipo | Contenido |
|---|---|---|
| `/waam/state` | `std_msgs/msg/String` | Telemetría en JSON |
| `/waam/cmd` | `std_msgs/msg/String` | Comandos en JSON |
| `/joint_states` | `sensor_msgs/msg/JointState` | Opcional. Ejes `eje_x`, `eje_y`, `eje_z` en metros |

## 5. PLC: variables (OPC UA) y registros (Modbus TCP)

Los comandos usan un protocolo de enlace por flanco: el gemelo escribe primero los argumentos, después `CmdCodigo` y
por último incrementa `CmdSeq`. El PLC ejecuta cuando detecta el cambio de `CmdSeq`.

Códigos: 1 mover, 2 referenciar, 3 iniciar, 4 pausar, 5 reanudar, 6 detener, 7 restablecer, 8 paro, 9 arco.
Estado: 0 IDLE, 1 RUN, 2 HOLD, 3 ALARM, 4 ESTOP, 5 HOMING.

| Variable (DB_WAAM) | Tipo | Registro Modbus (holding, base 0) | Sentido |
|---|---|---|---|
| PosX, PosY, PosZ | Real | 0, 2, 4 | lectura |
| Voltaje, Corriente, VelAlambre | Real | 6, 8, 10 | lectura |
| Temperatura, Gas | Real | 12, 14 | lectura |
| Estado | Int | 16 | lectura |
| ArcoOn, Ocupado, Referenciado | Bool | 17 (bits 0, 1, 2) | lectura |
| Linea | Int | 18 | lectura |
| CmdCodigo, CmdSeq | Int | 100, 101 | escritura |
| ObjX, ObjY, ObjZ, Avance | Real | 102, 104, 106, 108 | escritura |
| ArcoReq | Bool | 110 | escritura |
| SetVoltaje, SetVelAlambre | Real | 112, 114 | escritura |

Los Real ocupan dos registros (IEEE 754, palabra alta primero; `wordSwap: true` invierte el orden).

En OPC UA el identificador de cada nodo se arma como `prefix` + nombre. Para un S7-1500 con el bloque `DB_WAAM`:
`"prefix": "ns=3;s=\"DB_WAAM\".", "quote": true` produce `ns=3;s="DB_WAAM"."PosX"`. Los nombres se cambian en `nodes`.
El gemelo lee el tipo de dato de cada variable de comando al conectarse y escribe con ese tipo. La conexión usa el
modo de seguridad `None`; el PLC debe permitirlo o hay que ampliar el driver con certificados.

Ejemplo de recepción en SCL (S7-1500):

```scl
IF "DB_WAAM".CmdSeq <> #seqAnterior THEN
    #seqAnterior := "DB_WAAM".CmdSeq;
    CASE "DB_WAAM".CmdCodigo OF
        1:  // mover: objetivo en ObjX/ObjY/ObjZ [mm], Avance [mm/min]; ArcoReq vale para todo el tramo
            #objetivoX := "DB_WAAM".ObjX;  #objetivoY := "DB_WAAM".ObjY;  #objetivoZ := "DB_WAAM".ObjZ;
            #avance := "DB_WAAM".Avance;   #arco := "DB_WAAM".ArcoReq;    #ejecutarMovimiento := TRUE;
        2:  #referenciar := TRUE;
        6:  #detener := TRUE;  #arco := FALSE;
        8:  #paro := TRUE;     #arco := FALSE;
        9:  #arco := "DB_WAAM".ArcoReq;
    END_CASE;
END_IF;
// "DB_WAAM".Ocupado debe ser TRUE mientras haya movimiento: el gemelo espera a que vuelva a FALSE
// y a que la posición llegue al objetivo (±0,3 mm) antes de enviar el siguiente tramo.
```

## 6. Node-RED

Importar `integraciones/node-red/flujo_dtwaam.json`. El flujo usa solo nodos básicos e incluye un PLC simulado para
probar de inmediato con el perfil «PLC vía Node-RED (MQTT)». Para el PLC real, sustituya los dos nodos marcados
«(reemplazar)» por los nodos de lectura y escritura de su PLC (por ejemplo `node-red-contrib-s7` o
`node-red-contrib-opcua`): el nodo «Comando → variables PLC» entrega un objeto `{variable: valor}` y el nodo
«Variables PLC → estado JSON» espera un objeto con los nombres de la tabla anterior.

Hace falta un broker MQTT accesible para ambos: Mosquitto en el equipo de Node-RED, o el broker integrado del gemelo
(Conexiones → Servicios del gemelo).
