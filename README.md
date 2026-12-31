# DT-WAAM: gemelo digital para manufactura aditiva por arco y alambre, con análisis termomecánico y metalúrgico de la limpieza entre capas

**Jorge Nicolás Garzón Acevedo**

Universidad Nacional de Colombia, Sede Bogotá

Correspondencia: jngarzona@unal.edu.co

Versión 0.9.0 - diciembre de 2026 - Uso exclusivamente académico ([licencia](LICENSE.md))

**Página web interactiva de la investigación: [abrir Gemelo digital WAAM](https://nicolas-eule.github.io/WAAM-Gantry-Welding-Digital-Twin-FEA/)**

![Máquina WAAM durante la limpieza de una capa](docs/img/simulacion.png)

## Resumen

Se presenta DT-WAAM, un gemelo digital de escritorio para una máquina cartesiana de manufactura aditiva por arco y alambre (WAAM). La aplicación importa piezas, genera la trayectoria, revisa choques y límites, simula el depósito, exporta un programa verificable y se comunica con un PLC, un PAC o una Raspberry Pi por OPC UA, Modbus TCP, MQTT y ROS 2. Incluye una pistola con muñeca de dos ejes y una grata que limpia cada capa cuando la pieza baja a 150 °C.

Las ocho piezas de ejemplo de la aplicación se analizaron por elementos finitos con Gmsh y Julia, con y sin limpieza, sobre las mismas trayectorias que ejecuta el gemelo. El modelo acopla conducción con cambio de fase, plasticidad, microestructura y óxido atrapado. En ER70S-6, la rutina de limpieza aumentó la carga de fluencia en tracción vertical entre 10 % y 22 %; 84 % de ese aumento, en promedio, provino de retirar el óxido y el resto de la espera adicional. El costo fue un tiempo de fabricación entre 1,5 y 2,2 veces mayor. El beneficio depende del material: en aleaciones de níquel, los ensayos publicados no muestran efecto.

**Palabras clave:** WAAM, gemelo digital, elementos finitos, limpieza entre capas, microestructura, Julia, Gmsh, PLC, OPC UA, MQTT.

> **Alcance.** El modelo está verificado numéricamente, no validado con ensayos propios. Los parámetros son de demostración y no constituyen un procedimiento de soldadura.

## Contenido

1. [Introducción](#1-introducción)
2. [La máquina y la aplicación](#2-la-máquina-y-la-aplicación)
3. [Conexión con PLC, PAC, MQTT y otros sistemas](#3-conexión-con-plc-pac-mqtt-y-otros-sistemas)
4. [Modelo matemático](#4-modelo-matemático)
5. [Metalurgia de la limpieza entre capas](#5-metalurgia-de-la-limpieza-entre-capas)
6. [Método de elementos finitos](#6-método-de-elementos-finitos)
7. [Resultados por pieza](#7-resultados-por-pieza)
8. [Efecto del material de aporte](#8-efecto-del-material-de-aporte)
9. [Discusión y límites](#9-discusión-y-límites)
10. [Conclusiones](#10-conclusiones)
11. [Instalación y reproducción](#11-instalación-y-reproducción)
12. [Referencias](#12-referencias)
13. [Licencia, autoría y contacto](#13-licencia-autoría-y-contacto)
14. [Créditos](#14-créditos)

## 1. Introducción

En WAAM, un arco eléctrico funde un alambre y lo deposita por capas. El proceso produce piezas grandes a bajo costo, pero cada cordón se deposita sobre metal caliente y, con frecuencia, cubierto de óxido. En aceros con manganeso y silicio, el óxido forma islas de silicato visibles sobre el cordón [1].

De ahí surgen dos preguntas prácticas: cuánto esperar entre capas y si conviene limpiar cada una. Los datos publicados no dan una respuesta única. En ER70S-6, retirar el óxido de cada capa elevó la fluencia de 348,8 a 394,0 MPa, aunque los autores advierten que también cambió el tiempo de espera [1]. En Inconel 718, el óxido no afectó las propiedades mecánicas, porque la película formada es delgada y protectora [2].

Este trabajo aporta una herramienta que permite estudiar ambas decisiones sobre la misma trayectoria que ejecutará la máquina, y separa el efecto de esperar del efecto de limpiar.

## 2. La máquina y la aplicación

### 2.1 Máquina

La máquina es un pórtico cartesiano con recorridos de 720 x 650 x 200 mm en X, Y y Z. El carro lleva adelante la pistola de soldadura MIG y atrás la grata. El gemelo digital es muy similar al diseño final de la máquina.

| Elemento | Descripción |
|---|---|
| Efector 1 | Pistola en soporte fijo o en muñeca de dos ejes: B inclina hasta 60° y C gira hasta 90° a cada lado |
| Efector 2 | Grata de copa de 75 mm en su propia muñeca: U inclina y V gira. Permanece a 90° mientras se suelda |
| Sustrato | Placa de 9,525 mm (3/8") sobre la mesa ranurada, ajustable a la pieza |

![Filete en T con la muñeca de dos ejes](docs/img/muneca.png)

### 2.2 Arquitectura

```mermaid
flowchart LR
  A[Pieza 3D, G-code,<br/>Python o paramétrico] --> B[Laminado y trayectoria]
  B --> C[Revisión: límites,<br/>choques, temperatura]
  C --> D[Simulación 3D]
  C --> E[Paquete de fabricación<br/>firmado]
  D <--> F[Núcleo del gemelo]
  F <-->|OPC UA, Modbus TCP,<br/>MQTT, ROS 2| G[PLC, PAC o Raspberry Pi]
  B -->|trayectorias con tiempo| H[Gmsh y Julia:<br/>térmico, metalurgia, resistencia]
```

### 2.3 Uso

1. **Preparar.** Se abre un modelo STL, 3MF, OBJ, AMF o STEP, se orienta, se escala y se lamina. También se admite G-code, Python o una geometría paramétrica.
2. **Limpiar.** «Activar rutina de limpieza» reescribe el programa: en cada espera, la grata gira hacia el cordón, lo recorre y vuelve a guardarse.
3. **Revisar.** El diagnóstico señala choques, límites y zonas calientes. Con errores no se puede exportar.
4. **Simular.** El depósito se reproduce en 3D, de ×1 a ×100.
5. **Exportar o ejecutar.** Se obtiene un paquete con G-code, informe, huella SHA-256 y firma, o se envía al controlador.

![Preparación de una pieza](docs/img/preparar.png)

El [manual de uso](manual/MANUAL.md) explica cada control con su imagen.

## 3. Conexión con PLC, PAC, MQTT y otros sistemas

El gemelo lee el estado de la máquina y le envía comandos con un mismo contrato de datos, sin importar el protocolo.

| Sistema | Protocolo | Puerto | Uso típico |
|---|---|---|---|
| PLC o PAC (por ejemplo, S7-1500) | OPC UA | 4840 | Variables por nombre, con tipo de dato |
| PLC o PAC | Modbus TCP | 502 | Registros; compatible con equipos antiguos |
| Raspberry Pi, ESP32 o SCADA | MQTT | 1883 | Mensajes JSON por temas |
| Raspberry Pi con ROS 2 | rosbridge (WebSocket) | 9090 | Tópicos `/waam/state` y `/waam/cmd` |
| Node-RED | MQTT | 1883 | Integración visual, tableros y bases de datos |

### 3.1 Procedimiento general

1. Conecte el equipo y el controlador a una **red aislada** y asigne direcciones fijas.
2. En **Ajustes**, escriba los límites y las medidas de la máquina.
3. En **Conexiones**, elija el protocolo, escriba dirección y puerto, y pulse **Probar**.
4. Pulse **Usar esta conexión**. Si hay un segundo enlace, por ejemplo Wi-Fi, el gemelo cambia a él cuando el primero falla.
5. Compruebe primero la lectura de posición. Después ejecute movimientos cortos **con el arco deshabilitado**.

### 3.2 PLC o PAC por OPC UA

Cree un bloque de datos `DB_WAAM` con acceso desde OPC UA y estas variables:

| Sentido | Variables |
|---|---|
| Lectura | `PosX`, `PosY`, `PosZ`, `Voltaje`, `Corriente`, `VelAlambre`, `Temperatura`, `Gas`, `Estado`, `ArcoOn`, `Ocupado`, `Referenciado`, `Linea` |
| Escritura | `CmdCodigo`, `CmdSeq`, `ObjX`, `ObjY`, `ObjZ`, `Avance`, `ArcoReq`, `SetVoltaje`, `SetVelAlambre` |

El gemelo escribe los argumentos, luego el código y por último incrementa `CmdSeq`. El PLC ejecuta al detectar ese cambio, de modo que nunca actúa con datos a medio escribir:

```scl
IF "DB_WAAM".CmdSeq <> #seqAnterior THEN
    #seqAnterior := "DB_WAAM".CmdSeq;
    CASE "DB_WAAM".CmdCodigo OF
        1: #objetivoX := "DB_WAAM".ObjX;  #objetivoY := "DB_WAAM".ObjY;  #objetivoZ := "DB_WAAM".ObjZ;
           #avance := "DB_WAAM".Avance;   #arco := "DB_WAAM".ArcoReq;    #ejecutarMovimiento := TRUE;
        6: #detener := TRUE;  #arco := FALSE;
        8: #paro := TRUE;     #arco := FALSE;
    END_CASE;
END_IF;
```

### 3.3 Modbus TCP

Las mismas variables ocupan registros de retención: posición en 0, 2 y 4; señales de proceso de 6 a 14; estado en 16; comando y secuencia en 100 y 101; destino y avance de 102 a 108. Los valores reales usan dos registros IEEE 754.

### 3.4 MQTT y Node-RED

| Tema | Sentido | Contenido |
|---|---|---|
| `waam/state` | Controlador a gemelo | Estado en JSON, 10 Hz recomendado |
| `waam/cmd` | Gemelo a controlador | Comandos en JSON, QoS 1 |
| `waam/twin` | Gemelo a cualquiera | Indicadores y alarmas, cada 2 s |

```json
{"x": 312.4, "y": 325.0, "z": 21.5, "status": "RUN", "arc": true, "V": 18.1, "I": 112, "temp": 148}
```

La aplicación puede iniciar su propio servidor MQTT. El flujo de Node-RED listo para importar está en [integraciones/node-red](integraciones/node-red), y los agentes para Raspberry Pi en [integraciones/raspberry-pi](integraciones/raspberry-pi). El contrato completo está en [docs/INTERFAZ.md](docs/INTERFAZ.md).

> **Límite actual.** La muñeca y la grata no se accionan en una máquina real desde la aplicación hasta validar los ejes B, C, U y V, la salida del motor y la medición de temperatura. MQTT, Modbus y OPC UA viajan sin cifrar: use una red aislada. El paro de emergencia debe ser cableado.

## 4. Modelo matemático

### 4.1 Cinemática

El programa da la posición de la **punta** del alambre $`\mathbf p`$. Con la muñeca, la dirección de la pistola es

```math
\mathbf u(b,c) = \begin{bmatrix} \sin b\,\cos c \\ \sin b\,\sin c \\ \cos b \end{bmatrix}
```

y los ejes X, Y, Z deben ubicarse en

```math
\mathbf e = \mathbf p + L\,\left[\mathbf u(b,c) - \hat{\mathbf z}\right] + d_z\,\hat{\mathbf z}
```

con $`L = 130`$ mm, distancia del eje B a la punta, y $`d_z = 40`$ mm. Así la punta no se mueve cuando la pistola gira. La grata cumple una relación análoga: el centro de sus cerdas está en

```math
\mathbf g = \mathbf e + \mathbf d_g + L_g\left[\hat{\mathbf z} - \mathbf u(U,V)\right], \qquad L_g = 115\ \text{mm}
```

y se guarda con $`U = 90^\circ`$, $`V = -90^\circ`$. Al limpiar, copia la inclinación de la pistola; en un filete se inclina al lado contrario.

Para un tramo de dirección $`\hat{\mathbf d}`$, la velocidad queda limitada por el eje más lento y la duración, por el movimiento más largo entre avance y giro:

```math
v = \min\left(F,\ \min_i \frac{v_{i,\max}}{|\hat d_i|}\right), \qquad \Delta t = \max\left(\frac{\ell}{v},\ \frac{|\Delta b|}{\omega_{\max}},\ \frac{|\Delta c|}{\omega_{\max}}\right)
```

### 4.2 Balance de material

La sección del cordón sale de conservar el volumen de alambre:

```math
A = \frac{\pi d_w^2}{4}\,\frac{v_w}{v}
```

Con alambre de 1,2 mm y avance de 4 mm/s, un cordón de 6 x 2 mm exige $`v_w = 2{,}55`$ m/min. Ese es el valor usado en el análisis. El valor de demostración de la aplicación, 4 m/min, deposita 18,8 mm² por capa: con capas de 2 mm daría un cordón de 9,4 mm de ancho. **Antes de fabricar, la altura de capa, el ancho y el alambre deben ajustarse entre sí.**

### 4.3 Térmico

**En línea.** Para estimar esperas en tiempo real, la aplicación usa una masa concentrada:

```math
\frac{dT}{dt} = \frac{\eta V I}{m\,c_p} - \frac{T - T_a}{\tau} \quad\Rightarrow\quad t_{espera} = \tau \ln\frac{T_0 - T_a}{T_{obj} - T_a}
```

**Elementos finitos.** Se resuelve la conducción en forma de entalpía, que incluye el calor latente:

```math
\frac{\partial H(T)}{\partial t} = \mathrm{div}\left(k(T)\,\nabla T\right) + q, \qquad H(T) = \int_{T_0}^{T} \rho c_p\,dT' + \rho L_f f_l(T)
```

El arco es el doble elipsoide de Goldak [3], normalizado para que su integral sea $`Q = \eta V I`$:

```math
q(\xi,y,z) = \frac{6\sqrt3\,f\,Q}{\pi^{3/2}\,a\,b\,c}\ \exp\left[-3\left(\frac{\xi^2}{a^2} + \frac{y^2}{b^2} + \frac{z^2}{c^2}\right)\right]
```

En las superficies expuestas en cada instante hay convección y radiación, y en la base, contacto con la mesa:

```math
-k\,\frac{\partial T}{\partial n} = h_c (T - T_a) + \varepsilon\sigma\left(T^4 - T_a^4\right), \qquad -k\,\frac{\partial T}{\partial n} = h_b (T - T_a)
```

La limpieza interviene aquí de dos formas: cambia la espera y reduce la emisividad $`\varepsilon`$, porque el metal cepillado irradia menos que el oxidado.

### 4.4 Tensiones y deformaciones

La deformación total se descompone en elástica, plástica y térmica, con plasticidad J2 y endurecimiento isótropo:

```math
\boldsymbol\varepsilon = \boldsymbol\varepsilon^e + \boldsymbol\varepsilon^p + \alpha(T)\,(T - T_{rec})\,\mathbf I, \qquad \sqrt{\tfrac32\,\mathbf s : \mathbf s}\ \le\ \sigma_y(T) + H\,\bar\varepsilon^p
```

Cada capa nace sin esfuerzo a la temperatura de recocido $`T_{rec}`$ y se contrae al enfriarse contra la pieza ya fría. De ahí provienen la tensión residual y el alabeo, que se mide al soltar las bridas:

```math
\delta = \max_i r_i - \min_i r_i, \qquad r_i = w_i - (a_0 + a_1 x_i + a_2 y_i)
```

### 4.5 Resistencia de la pieza

La carga vertical que lleva a fluencia toda la sección de la capa más débil es

```math
F_{lim} = \min_k \sum_{e \in k} \sigma_{y,e}\,(1 - d_k)\,A_e
```

donde $`d_k`$ es la fracción de la interfaz $`k`$ sin unión por el óxido. Bajo carga lateral se resuelve la pieza en régimen elástico y se obtiene la carga que inicia la fluencia:

```math
F_{adm} = F\,\min_e \frac{\sigma_{y,e}\,(1 - d_k)}{\sigma_{vm,e}}
```

Se descarta el 0,5 % de elementos más cargados, porque la esquina con el sustrato es una singularidad cuyo valor depende de la malla.

## 5. Metalurgia de la limpieza entre capas

### 5.1 Qué ocurre si no se limpia

1. El baño arrastra parte del óxido a la superficie nueva y atrapa el resto en la interfaz.
2. Donde queda una isla, el grano nuevo no continúa el de la capa anterior y falta unión.
3. La isla concentra esfuerzo. En carga repetida puede iniciar una grieta.

Si $`A_0`$ es la fracción de óxido que forma cada capa, $`\eta`$ la eficacia de la grata y $`\varphi`$ la parte que el baño vuelve a llevar a la superficie, la cobertura $`a_k`$ y el óxido atrapado $`d_k`$ siguen

```math
a_{k+1} = A_0 + \varphi\,(1 - \eta)\,a_k, \qquad d_k = (1 - \varphi)(1 - \eta)\,a_k
```

y tienden a

```math
d_\infty = \frac{(1-\varphi)(1-\eta)}{1 - \varphi(1-\eta)}\,A_0
```

Sin limpieza, $`d_\infty = A_0`$: todo el óxido termina atrapado. Con $`\eta = 0{,}9`$ y $`\varphi = 0{,}8`$, solo queda 2,2 % de $`A_0`$. Ambos valores son supuestos.

### 5.2 Microestructura y propiedades

En los aceros, el tiempo de enfriamiento entre 800 y 500 °C, $`t_{8/5}`$, fija el grano ferrítico y este la fluencia por Hall-Petch:

```math
d_g = 7\,\mu\text{m}\,\sqrt{\frac{t_{8/5}}{10\ \text{s}}}, \qquad \sigma_y = \sigma_{y,ref} + k_{HP}\left(d_g^{-1/2} - d_{ref}^{-1/2}\right)
```

con $`k_{HP} = 17{,}4`$ MPa mm$`^{1/2}`$ [4]. La dureza y la rotura se obtienen de $`\sigma_y = -90{,}7 + 2{,}876\,HV`$ y $`\sigma_u = -99{,}8 + 3{,}734\,HV`$ [5]. El grano de referencia, 7 µm a 10 s, es coherente con la ecuación de Pickering: predice 381 MPa para ER70S-6, cerca de los 394 MPa medidos con limpieza [1]. El exponente 0,5 es un supuesto; la tendencia, grano más grueso con enfriamiento más lento, está documentada [6].

En las aleaciones no ferríticas se informa el espaciamiento dendrítico, $`\lambda = A\,\dot T^{-n}`$, como orden de magnitud.

La fatiga con un defecto de área proyectada $`A_d`$ sigue a Murakami [7], con el límite del material sano:

```math
\sigma_w = \min\left(1{,}6\,HV,\ \frac{1{,}56\,(HV + 120)}{(\sqrt{A_d})^{1/6}}\right)
```

![Límite de fatiga y tamaño del defecto](julia/figuras/fatiga.png)

Una partícula aislada de 10 µm no reduce la fatiga. Una isla de 200 µm la baja de 264 a 184 MPa, y una escoria de 1 mm, a 141 MPa. **La fatiga es la propiedad más sensible a no limpiar.**

### 5.3 Simulación microestructural

![Granos de solidificación y resistencia de la interfaz](julia/figuras/micro.png)

**Crecimiento de grano.** Un autómata celular solidifica tres capas de 0,6 mm. Con la interfaz limpia, los granos la atraviesan (continuidad epitaxial de 100 %). Con islas sobre 25 % de la interfaz, la continuidad baja a 81 % y el grano se afina de 153 a 109 µm, porque nacen granos nuevos sobre el óxido. El afino no compensa la falta de unión. El resultado es cualitativo.

**Resistencia de la interfaz.** Un volumen representativo elastoplástico con islas sin unión pierde 15 % de resistencia con 12,5 % de cobertura, cerca de la ley de sección neta $`(1-d)`$ usada en las piezas. Con más cobertura, el metal entre islas queda confinado y resiste más de lo que predice esa ley, que resulta conservadora. La deformación, en cambio, se concentra junto a las islas y supera seis veces la media.

## 6. Método de elementos finitos

```mermaid
flowchart TD
  T[Trayectoria con tiempos<br/>de la aplicación] --> N[Instante en que nace cada elemento]
  G[Gmsh: planta de la pieza<br/>y del sustrato] --> M[Julia: extrusión por capas<br/>en hexaedros]
  M --> N
  N --> TH[Térmico: entalpía y Goldak]
  TH --> ME[t8/5, grano, dureza, óxido]
  TH --> SR[Tensión residual y alabeo]
  ME --> SR
  ME --> CA[Prueba de carga]
  SR --> R[Resultados con y sin limpieza]
```

- **Malla.** Gmsh divide la planta en cuadriláteros y Julia los extruye, una fila de hexaedros por capa. El jarrón gira 1° por milímetro, como la pieza real.
- **Depósito.** Cada elemento se activa cuando el arco pasa por él, según la trayectoria exportada por la aplicación.
- **Tiempo.** Euler implícito, con pasos de 1,25 s durante el arco. Newton en entalpía [8].
- **Mecánica.** Hexaedros con dilatación media (B-barra), una solución por capa. El incremento se parte a la mitad si el equilibrio no converge.
- **Material.** Propiedades según la temperatura. Para el acero, factores de EN 1993-1-2 [9]. Todos los valores están en [materiales.toml](julia/parametros/materiales.toml).

| Parámetro | Valor |
|---|---|
| Potencia absorbida, ER70S-6 | 18 V x 109 A x 0,80 = 1570 W |
| Avance | 4 mm/s |
| Emisividad, oxidado y limpio | 0,80 y 0,35 [10] |
| Convección; contacto con la mesa | 15 W/m²K; 300 W/m²K |
| Espera sin limpieza; con limpieza | 45 s fijos; hasta 150 °C |
| Óxido sin limpiar, ER70S-6 | $`A_0`$ = 0,115, ajustado a [1] |

### 6.1 Verificación

| Prueba | Resultado |
|---|---|
| Conservación de energía en las piezas analizadas | Error relativo menor que $`10^{-7}`$ |
| Tracción elástica de una barra | Error de menos de 0,01 % frente a la solución exacta |
| Conducción en un sólido semiinfinito | Error máximo de 0,07 % frente a la solución exacta |
| Coincidencia entre malla y trayectoria | Toda celda queda a menos de 10 mm del cordón que la deposita; si no, el cálculo se detiene |
| Balance de óxido entre capas | Error menor que $`10^{-12}`$ |
| Malla y paso más finos en el muro (2,5 mm y 0,8 s) | Carga de fluencia: -0,1 %. Alabeo: +36,5 %. Temperatura entre capas: +0,4 % |

Se repiten con `julia --project=. pruebas.jl`, en la carpeta `julia`.

### 6.2 Sensibilidad a la malla en Julia

Muro recto sin limpieza, con tres tamaños de elemento a lo largo del cordón. La malla de 1,7 mm usa además cuatro elementos en el ancho, en lugar de dos. Las tres tienen un elemento en la altura de cada capa.

| Tamaño [mm] | Elementos | T máxima entre capas [°C] | $`F_{lim}`$ [kN] | Alabeo [mm] | Tensión residual media [MPa] |
|---|---|---|---|---|---|
| 4,0 (usada en los resultados) | 2436 | 256 | 283 | 0,52 | 98 |
| 2,5 | 4572 | 257 | 283 | 0,71 | 95 |
| 1,7 | 11 220 | 258 | 283 | 0,83 | 233 |

La temperatura y la carga de fluencia no cambian con estas mallas. El alabeo y la tensión residual sí.

### 6.3 Comparación con otro programa: CalculiX

La mecánica se repitió en [CalculiX](https://www.calculix.de/) 2.21, un programa de elementos finitos de código abierto, con la misma malla, las mismas propiedades y las mismas temperaturas. Los archivos se generan desde Julia y la comparación completa está en [comparacion](comparacion/README.md).

| Caso | Magnitud | Julia | CalculiX, lineal | CalculiX, cuadrático |
|---|---|---|---|---|
| Muro, carga lateral elástica | Desplazamiento de la carga [mm] | 0,0101 | 0,0085 | 0,0098 |
| Muro, carga lateral elástica | von Mises medio de la pieza [MPa] | 6,9 | 5,9 | 6,3 |
| Muro, malla de 4 mm | Alabeo [mm] | 0,52 | 0,77 | 0,08 |
| Muro, malla de 4 mm | von Mises medio de la pieza [MPa] | 98 | 114 | 83 |
| Muro, malla de 2,5 mm | Alabeo [mm] | 0,71 | 0,90 | sin calcular |
| Muro, malla de 2,5 mm | von Mises medio de la pieza [MPa] | 96 | 124 | sin calcular |
| Muro, malla de 1,7 mm | Alabeo [mm] | 0,83 | 0,95 | sin calcular |
| Muro, malla de 1,7 mm | von Mises medio de la pieza [MPa] | 233 | 179 | sin calcular |
| Cilindro D80, malla de 4 mm | Alabeo [mm] | 0,31 | 0,42 | sin calcular |
| Cilindro D80, malla de 4 mm | von Mises medio de la pieza [MPa] | 178 | 196 | sin calcular |

El elemento lineal es C3D8 y el cuadrático, C3D20 en la prueba elástica y C3D20R en las demás.

![Alabeo según la malla y el programa](comparacion/alabeo.png)

- **Los dos programas calculan lo mismo, pero con elementos distintos.** En la carga elástica, el elemento cuadrático sirve de referencia: Julia queda a 3,5 % y el lineal de CalculiX, a 12,6 %.
- **El alabeo no es confiable en ninguno de los dos.** Con un elemento por capa, CalculiX da entre 15 y 48 % más que Julia. La diferencia baja al refinar a lo largo del cordón, pero ambos valores siguen subiendo.
- **La altura de la capa es lo que más pesa.** Al dividirla en dos y en cuatro, el alabeo del muro pasa de 0,77 a 0,20 y 0,28 mm; con elementos cuadráticos es 0,08 mm. En el cilindro pasa de 0,42 a 0,06 mm con dos. Todavía no converge.
- **Causa probable.** Cada capa nueva se contrae cerca de 1,2 % y deforma plásticamente la anterior. Un solo elemento lineal no representa ese gradiente.
- **La carga de fluencia no usa esta solución mecánica.** Depende de la temperatura y de la metalurgia, que no se compararon con CalculiX.

No se incluyen resultados de ANSYS. La licencia estudiantil revisada no permite publicar esta comparación sin autorización escrita; el detalle está en [ansys](ansys/README.md).

## 7. Resultados por pieza

Las ocho piezas se calcularon con ER70S-6. La columna "Solo espera" mantiene el enfriamiento a 150 °C sin retirar el óxido, para separar los dos efectos.

| Pieza | Tiempo [min] | T máxima entre capas [°C] | Fluencia efectiva [MPa] | $`F_{lim}`$ sin limpieza [kN] | Solo espera [kN] | Con limpieza [kN] | Aumento [%] |
|---|---|---|---|---|---|---|---|
| Muro recto | 16 / 30 | 256 / 102 | 346 / 373 | 283 | 286 | **317** | 12 |
| Cilindro D80 | 27 / 47 | 238 / 87 | 342 / 371 | 469 | 472 | **527** | 12 |
| Torre hexagonal | 33 / 65 | 331 / 95 | 331 / 364 | 380 | 389 | **437** | 15 |
| Muro ondulado | 23 / 41 | 271 / 91 | 339 / 368 | 336 | 339 | **379** | 13 |
| Cilindro doble | 34 / 56 | 226 / 89 | 365 / 398 | 817 | 830 | **926** | 13 |
| Jarrón girado | 53 / 117 | 397 / 104 | 318 / 357 | 382 | 401 | **451** | 18 |
| Brida | 66 / 100 | 186 / 54 | 384 / 410 | 2952 | 2989 | **3251** | 10 |
| Soporte en L | 60 / 121 | 355 / 96 | 333 / 382 | 834 | 905 | **1018** | 22 |

Donde hay dos valores, el primero es sin limpieza y el segundo con limpieza.

![Comparación de las ocho piezas](julia/figuras/piezas.png)

- **La pieza que más se beneficia es el soporte en L** (22 %); la que menos, la brida (10 %). Las piezas de capa corta acumulan más calor: sin control de temperatura, el jarrón girado llega a 397 °C entre capas.
- **Retirar el óxido aporta entre 9 y 14 puntos porcentuales**, casi igual en todas las piezas. El aporte de la espera sí depende de la geometría: de 1 a 9 puntos.
- **No hay conclusión sobre el alabeo ni la tensión residual.** Con un elemento por capa no han convergido (sección 6.3), así que no se comparan aquí. Los campos de tensión de las figuras son solo cualitativos.

![Temperatura de la capa en curso](julia/figuras/historia.png)

Cada pieza se muestra a continuación en tres vistas: el depósito en la aplicación, con limpieza; la temperatura calculada, sin y con limpieza; y los campos finales.

### 7.1 Muro recto 150 mm

Muro de un cordón, 150 mm de largo. Es la geometría de referencia para extraer probetas. 12 capas, 2436 elementos.

| Depósito y limpieza en el gemelo |
|---|
| ![Depósito: Muro recto](julia/figuras/deposito_muro_recto.gif) |

![Temperatura calculada: Muro recto](julia/figuras/termica_muro_recto.gif)

![Campos finales: Muro recto](julia/figuras/campos_muro_recto.png)

| Magnitud | Sin limpieza | Con limpieza |
|---|---|---|
| Enfriamiento $`t_{8/5}`$ medio | 16,7 s | 15,5 s |
| Tamaño de grano medio | 8,9 µm | 8,5 µm |
| Dureza media | 161 HV | 162 HV |
| Óxido atrapado en la interfaz | 10,5 % | 0,2 % |
| Carga lateral al inicio de la fluencia | 31,6 kN | 32,4 kN |
| Límite de fatiga estimado | 181 MPa | 259 MPa |

### 7.2 Cilindro D80

Pared circular de un cordón. No tiene extremos libres, por lo que retiene más tensión circunferencial que el muro. 15 capas, 4440 elementos.

| Depósito y limpieza en el gemelo |
|---|
| ![Depósito: Cilindro D80](julia/figuras/deposito_cilindro_d80.gif) |

![Temperatura calculada: Cilindro D80](julia/figuras/termica_cilindro_d80.gif)

![Campos finales: Cilindro D80](julia/figuras/campos_cilindro_d80.png)

| Magnitud | Sin limpieza | Con limpieza |
|---|---|---|
| Enfriamiento $`t_{8/5}`$ medio | 17,0 s | 16,4 s |
| Tamaño de grano medio | 8,9 µm | 8,8 µm |
| Dureza media | 160 HV | 161 HV |
| Óxido atrapado en la interfaz | 11,0 % | 0,2 % |
| Carga lateral al inicio de la fluencia | 74,9 kN | 84,2 kN |
| Límite de fatiga estimado | 181 MPa | 257 MPa |

### 7.3 Torre hexagonal

Pared hexagonal alta y de perímetro corto. Es el caso típico de acumulación de calor. 20 capas, 3654 elementos.

| Depósito y limpieza en el gemelo |
|---|
| ![Depósito: Torre hexagonal](julia/figuras/deposito_torre_hexagonal.gif) |

![Temperatura calculada: Torre hexagonal](julia/figuras/termica_torre_hexagonal.gif)

![Campos finales: Torre hexagonal](julia/figuras/campos_torre_hexagonal.png)

| Magnitud | Sin limpieza | Con limpieza |
|---|---|---|
| Enfriamiento $`t_{8/5}`$ medio | 20,9 s | 18,8 s |
| Tamaño de grano medio | 9,9 µm | 9,4 µm |
| Dureza media | 157 HV | 158 HV |
| Óxido atrapado en la interfaz | 11,3 % | 0,2 % |
| Carga lateral al inicio de la fluencia | 58,3 kN | 68,0 kN |
| Límite de fatiga estimado | 179 MPa | 254 MPa |

### 7.4 Muro ondulado 160 mm

Muro de curvatura alternada. La ondulación aumenta su rigidez lateral. 15 capas, 3504 elementos.

| Depósito y limpieza en el gemelo |
|---|
| ![Depósito: Muro ondulado](julia/figuras/deposito_muro_sinusoidal.gif) |

![Temperatura calculada: Muro ondulado](julia/figuras/termica_muro_sinusoidal.gif)

![Campos finales: Muro ondulado](julia/figuras/campos_muro_sinusoidal.png)

| Magnitud | Sin limpieza | Con limpieza |
|---|---|---|
| Enfriamiento $`t_{8/5}`$ medio | 18,3 s | 17,3 s |
| Tamaño de grano medio | 9,2 µm | 9,0 µm |
| Dureza media | 159 HV | 160 HV |
| Óxido atrapado en la interfaz | 11,0 % | 0,2 % |
| Carga lateral al inicio de la fluencia | 38,0 kN | 39,3 kN |
| Límite de fatiga estimado | 180 MPa | 256 MPa |

### 7.5 Cilindro de doble pared

Dos paredes concéntricas unidas. La segunda pasada recalienta la primera. 12 capas, 4140 elementos.

| Depósito y limpieza en el gemelo |
|---|
| ![Depósito: Cilindro doble](julia/figuras/deposito_cilindro_doble_pared.gif) |

![Temperatura calculada: Cilindro doble](julia/figuras/termica_cilindro_doble_pared.gif)

![Campos finales: Cilindro doble](julia/figuras/campos_cilindro_doble_pared.png)

| Magnitud | Sin limpieza | Con limpieza |
|---|---|---|
| Enfriamiento $`t_{8/5}`$ medio | 10,5 s | 9,1 s |
| Tamaño de grano medio | 7,1 µm | 6,6 µm |
| Dureza media | 168 HV | 170 HV |
| Óxido atrapado en la interfaz | 10,5 % | 0,2 % |
| Carga lateral al inicio de la fluencia | 194,0 kN | 220,1 kN |
| Límite de fatiga estimado | 186 MPa | 273 MPa |

### 7.6 Jarron hexagonal girado

Hexágono que gira 1° por milímetro de altura. Cada capa queda desplazada respecto a la anterior. 30 capas, 5916 elementos.

| Depósito y limpieza en el gemelo |
|---|
| ![Depósito: Jarrón girado](julia/figuras/deposito_jarron_hexagonal_girado.gif) |

![Temperatura calculada: Jarrón girado](julia/figuras/termica_jarron_hexagonal_girado.gif)

![Campos finales: Jarrón girado](julia/figuras/campos_jarron_hexagonal_girado.png)

| Magnitud | Sin limpieza | Con limpieza |
|---|---|---|
| Enfriamiento $`t_{8/5}`$ medio | 26,4 s | 21,7 s |
| Tamaño de grano medio | 11,1 µm | 10,1 µm |
| Dureza media | 154 HV | 156 HV |
| Óxido atrapado en la interfaz | 11,5 % | 0,2 % |
| Carga lateral al inicio de la fluencia | 62,2 kN | 73,3 kN |
| Límite de fatiga estimado | 177 MPa | 250 MPa |

### 7.7 Brida con agujero

Pieza maciza baja, con relleno. Tiene la mayor sección y la capa más larga. 8 capas, 7900 elementos.

| Depósito y limpieza en el gemelo |
|---|
| ![Depósito: Brida](julia/figuras/deposito_brida_con_agujero.gif) |

![Temperatura calculada: Brida](julia/figuras/termica_brida_con_agujero.gif)

![Campos finales: Brida](julia/figuras/campos_brida_con_agujero.png)

| Magnitud | Sin limpieza | Con limpieza |
|---|---|---|
| Enfriamiento $`t_{8/5}`$ medio | 8,3 s | 8,1 s |
| Tamaño de grano medio | 6,2 µm | 6,1 µm |
| Dureza media | 173 HV | 174 HV |
| Óxido atrapado en la interfaz | 9,1 % | 0,2 % |
| Carga lateral al inicio de la fluencia | 1218,0 kN | 1297,8 kN |
| Límite de fatiga estimado | 189 MPa | 279 MPa |

### 7.8 Soporte en L

Dos paredes en ángulo recto, con relleno. Su asimetría favorece el alabeo. 20 capas, 4604 elementos.

| Depósito y limpieza en el gemelo |
|---|
| ![Depósito: Soporte en L](julia/figuras/deposito_soporte_L.gif) |

![Temperatura calculada: Soporte en L](julia/figuras/termica_soporte_L.gif)

![Campos finales: Soporte en L](julia/figuras/campos_soporte_L.png)

| Magnitud | Sin limpieza | Con limpieza |
|---|---|---|
| Enfriamiento $`t_{8/5}`$ medio | 20,3 s | 13,5 s |
| Tamaño de grano medio | 9,7 µm | 7,9 µm |
| Dureza media | 158 HV | 165 HV |
| Óxido atrapado en la interfaz | 11,3 % | 0,2 % |
| Carga lateral al inicio de la fluencia | 145,1 kN | 162,0 kN |
| Límite de fatiga estimado | 179 MPa | 264 MPa |


## 8. Efecto del material de aporte

El cilindro se repitió con cinco alambres. La confianza en cada resultado es distinta y se indica en la tabla:

| Alambre | Aleación | Óxido por capa, $`A_0`$ | Origen | Fluencia sin / con [MPa] | Cambio [%] | Tiempo sin / con [min] |
|---|---|---|---|---|---|---|
| ER70S-6 | Acero al carbono | 0,115 | Ajustada a una medida [1] | 342 / 371 | +8 | 27 / 47 |
| E71T-11 | Acero, tubular autoprotegido | 0,3 | Supuesta | 344 / 409 | +19 | 27 / 46 |
| ER316LSi | Acero inoxidable | 0,04 | Supuesta | 321 / 330 | +3 | 27 / 68 |
| ER5356 | Aluminio y magnesio | 0,06 | Supuesta | 115 / 120 | +4 | 27 / 33 |
| ERNiCrMo-3 | Níquel (tipo 625) | 0 | Sin efecto, según ensayos en níquel [2] | 390 / 390 | 0 | 27 / 77 |

![Comparación de materiales](julia/figuras/materiales.png)

Entre paréntesis, el origen del efecto del óxido. La tercera gráfica usa solo la metalurgia de la interfaz, sin el cambio de temperatura.

El alambre tubular sin gas es el que más depende de la limpieza (+19 % de fluencia efectiva), seguido por ER70S-6 (+8 %). En ERNiCrMo-3 el cambio es de 0 %, por construcción: su óxido se tomó sin efecto. Los valores supuestos ordenan los materiales por sensibilidad, pero **no deben citarse como datos medidos**.

| Material | Qué se forma en la superficie | Qué recomienda este análisis |
|---|---|---|
| ER70S-6 | Islas de silicato de Mn y Si | Limpiar cada capa. Beneficio moderado en resistencia y mayor en fatiga |
| E71T-11 | Escoria continua, porque no usa gas | **Limpieza obligatoria.** Es el caso más sensible y las guías de uso de este alambre también piden retirar la escoria entre pasadas |
| ER316LSi | Película de cromo con óxidos de Mn y Si | Limpiar si hay fatiga o corrosión. El efecto en fluencia es pequeño |
| ER5356 | Alúmina, que funde cerca de 2070 °C, y hollín de MgO | Limpiar poco antes de soldar: la alúmina no se refunde y retiene humedad, fuente de poros. En 5356 no se halló relación entre porosidad medida y resistencia [11] |
| ERNiCrMo-3 | Película delgada y protectora | La limpieza no se justifica por resistencia estática [2]; sí por inspección o corrosión |

La grata debe ser compatible con el metal: de acero inoxidable y exclusiva para inoxidable, níquel o aluminio. Una grata de acero al carbono los contamina.

## 9. Discusión y límites

- **Limpiar y esperar son decisiones distintas.** La rutina hace ambas, y el modelo muestra cuánto aporta cada una.
- **Limpiar tiene un costo térmico.** El metal brillante irradia menos que el oxidado, por lo que tarda más en enfriar.
- **Sin ensayos propios.** Solo ER70S-6 está ajustado a una medida publicada, y en esa medida la limpieza y la espera cambiaron juntas [1]. Por tanto, $`A_0 = 0{,}115`$ es una **cota superior** del efecto del óxido.
- **Ductilidad.** En ese mismo ensayo, la elongación bajó de 24,8 a 20,3 % con limpieza. El modelo no lo representa.
- **Cordón prismático.** No se calculan el baño, la penetración ni la rugosidad lateral, que también reducen la fatiga.
- **Alabeo y tensión residual sin converger.** Con un elemento por capa, sus valores no deben usarse como predicción (sección 6.3). La carga de fluencia no usa la solución mecánica.
- **Térmica sin contraste externo.** Se verificó contra una solución exacta y por conservación de energía, pero no se comparó con otro programa ni se refinó en la altura de la capa.
- **Escala.** Hay un elemento por capa. Los picos de temperatura y de esfuerzo local son orientativos; las comparaciones entre casos son más confiables que los valores absolutos.
- **Última capa.** No tiene metal encima que la restrinja y hay un solo elemento en su altura. Las puntas que aparecen en sus esquinas en la vista deformada son un artefacto numérico.
- **Transformación de fase.** La contracción del acero no incluye el cambio de volumen por transformación, por lo que la tensión residual puede estar sobrestimada.

El siguiente paso es medir: termopares en el sustrato, probetas de tracción en Z y macrografías, con y sin limpieza, a **igual tiempo de espera**.

## 10. Conclusiones

1. En ER70S-6, limpiar cada capa a 150 °C aumentó la carga de fluencia calculada entre 10 y 22 % en las ocho piezas, a cambio de 1,5 a 2,2 veces el tiempo de fabricación.
2. Cerca de 84 % de ese aumento proviene de retirar el óxido. El resto se obtiene solo con esperar, y es mayor en las piezas de capa corta.
3. El modelo no permite concluir si la limpieza cambia el alabeo o la tensión residual. Con un elemento por capa, ambos dependen de la malla: Julia y CalculiX coinciden en esa limitación.
4. A escala de grano, el óxido interrumpe el crecimiento epitaxial y concentra la deformación. Por eso la fatiga es más sensible que la resistencia estática.
5. La decisión depende del alambre: obligatoria en tubular autoprotegido, conveniente en ER70S-6 y no justificada por resistencia estática en aleaciones de níquel.
6. El gemelo ejecuta, simula y exporta la misma trayectoria que se analiza, y se conecta con un PLC, un PAC o una Raspberry Pi por cuatro protocolos.

## 11. Instalación y reproducción

**Aplicación.** Descargue el instalador en [Releases](../../releases/latest) o ejecútela desde el código con Node.js 22 o posterior:

```
cd app
npm ci
npm start
```

**Análisis.** Necesita [Julia](https://julialang.org/downloads/) 1.10 o posterior y [Gmsh](https://gmsh.info/) 4.11 o posterior:

```
cd julia
julia --project=. -e "using Pkg; Pkg.instantiate()"
julia -t auto --project=. ejecutar.jl cilindro_d80            # una pieza, sin y con limpieza
julia -t auto --project=. ejecutar.jl cilindro_d80 todos      # los cinco materiales
julia -t auto --project=. ejecutar.jl                         # las ocho piezas (varias horas)
julia --project=. microestructura.jl
python figuras.py
```

Cada resultado `*_campos.msh` se abre directamente en Gmsh. Los parámetros se cambian en [julia/parametros](julia/parametros).

| Carpeta | Contenido |
|---|---|
| [app](app) | Código de la aplicación y pruebas |
| [manual](manual/MANUAL.md) | Manual de uso con la imagen y la función de cada control, y licencia de uso |
| [julia](julia) | Solo Julia: modelo con Gmsh, trayectorias, parámetros, resultados y figuras |
| [comparacion](comparacion/README.md) | Julia frente a CalculiX: modelos, programa de comparación y resultados |
| [ansys](ansys/README.md) | Solo ANSYS: estado de la licencia y qué falta. Sin resultados |
| [web](web) | Página web de la investigación: [abrirla](https://nicolas-eule.github.io/WAAM-Gantry-Welding-Digital-Twin-FEA/) |
| [docs](docs) | Arquitectura, contrato de datos, seguridad y normas |
| [integraciones](integraciones) | Node-RED y Raspberry Pi |

**Privacidad.** Sin cuentas, sin telemetría y sin nube. [Detalle](PRIVACIDAD.md).

## 12. Referencias

1. *Mechanical Performance of ER70S-6 Low-Carbon Steel Fabricated by Wire Arc Additive Manufacturing*. Proceedings of ASPEN 2022, artículo OR-01-0075. [Texto](https://rpsonline.com.sg/proceedings/aspen2022/pdf/OR-01-0075.pdf)
2. *Investigation of process factors affecting mechanical properties of INCONEL 718 superalloy in wire + arc additive manufacture process*. Journal of Materials Processing Technology. [Resumen](https://www.sciencedirect.com/science/article/abs/pii/S0924013618304655)
3. Goldak, J., Chakravarti, A. y Bibby, M. (1984). A new finite element model for welding heat sources. *Metallurgical Transactions B*, 15, 299-305.
4. Pickering, F. B. (1978). *Physical Metallurgy and the Design of Steels*. Applied Science Publishers.
5. Pavlina, E. J. y Van Tyne, C. J. (2008). Correlation of yield strength and tensile strength with hardness for steels. *Journal of Materials Engineering and Performance*, 17, 888-893.
6. *Effect of Inter-Layer Cooling on Microstructure of Low-Carbon Steel Fabricated by Wire Arc Additive Manufacturing*. [Registro](https://www.researchgate.net/publication/380358797)
7. Murakami, Y. (1994). Inclusion rating by statistics of extreme values and its application to fatigue strength prediction and quality control of materials. *Journal of Research of the NIST*, 99, 345-351. [Texto](https://nvlpubs.nist.gov/nistpubs/jres/099/jresv99n4p345_a1b.pdf)
8. Swaminathan, C. R. y Voller, V. R. (1992). A general enthalpy method for modeling solidification processes. *Metallurgical Transactions B*, 23, 651-664.
9. EN 1993-1-2:2005. Eurocódigo 3: Proyecto de estructuras de acero. Parte 1-2: Estructuras expuestas al fuego.
10. *Determination of Steel Emissivity for the Temperature Prediction of Structural Steel Members in Fire*. Reporta 0,3 para acero limpio y 0,7 como valor con óxido. [Registro](https://www.researchgate.net/publication/273619606). El valor de 0,80 corresponde a acero oxidado en [tablas de emisividad](https://optris.com/us/technology/emissivity-table/).
11. *Characterization of 5356 Aluminum Walls Produced by Wire Arc Additive Manufacturing (WAAM)*. [Texto](https://pmc.ncbi.nlm.nih.gov/articles/PMC10094959/)

Las normas relacionadas con el proceso están en [docs/NORMAS.md](docs/NORMAS.md). La aplicación no está certificada en ninguna.

## 13. Licencia, autoría y contacto

Copyright (c) 2026 **Jorge Nicolás Garzón Acevedo**. Todos los derechos reservados.

- **Uso exclusivamente académico.** El uso industrial o comercial requiere autorización escrita previa: jngarzona@unal.edu.co.
- **Réplica del mecanismo.** El modelado de la máquina hace parte de la autoría del equipo PAI. Quien quiera replicarla, o basarse en su mecanismo, debe contactar antes al autor o al grupo de investigación, y citar esta obra.

| Contacto | Correo |
|---|---|
| Jorge Nicolás Garzón Acevedo, autor | jngarzona@unal.edu.co |
| Prof. Juan Hernando Reyes Pacheco, Grupo de Investigación ARGES | jhreyesp@unal.edu.co |
| David Felipe Ruiz Reyes, monitor académico y actual líder del Grupo ARGES, Soldadura y Ensayos No Destructivos | daruizre@unal.edu.co |

**Cómo citar**

> Garzón Acevedo, J. N. (2026). *DT-WAAM: gemelo digital para manufactura aditiva por arco y alambre* (versión 0.9.0) [Software]. Universidad Nacional de Colombia, Sede Bogotá. Modelo de la máquina: equipo PAI WAAM 2026-2S y Grupo de Investigación ARGES.

Documentos: [licencia](LICENSE.md), [créditos](CREDITOS.md), [términos de uso](TERMINOS.md), [privacidad](PRIVACIDAD.md), [seguridad](SECURITY.md) y [componentes de terceros](AVISOS_TERCEROS.md).

## 14. Créditos

El diseño y desarrollo de este gemelo digital y el análisis multifísico con elementos finitos y de modelación matemática de los sistemas corresponden únicamente a **Jorge Nicolás Garzón Acevedo**.

El modelado y el diseño de la máquina se realizaron con el equipo del Proyecto Aplicado de Ingeniería (PAI), Universidad Nacional de Colombia, Sede Bogotá, equipo que tuve el honor de liderar.

| Contribución | Autores |
|---|---|
| Diseños primarios de la máquina | Equipo PAI |
| Tablero eléctrico, diseño de circuitos e instrumentación | David Steven Pinzón Hernández, Jorge Nicolás Garzón Acevedo |
| Partes del diseño móvil y las estructuras inferiores | David Santiago Pérez Martínez, Samuel Esteban Bermúdez Villareal, Jorge Nicolás Garzón Acevedo |
| Planos de fabricación | Samuel Esteban Bermúdez Villareal, David Santiago Pirateque Suárez, Jorge Nicolás Garzón Acevedo |
| Ensamble de la máquina real | Todo el equipo |
