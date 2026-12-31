# Manual de uso de DT-WAAM

**Versión 0.9.0**

Autor: Jorge Nicolás Garzón Acevedo - jngarzona@unal.edu.co

Copyright (c) 2026 Jorge Nicolás Garzón Acevedo. Uso exclusivamente académico. El uso industrial requiere autorización escrita. Consulte la [licencia de uso](LICENCIA_DE_USO.md) incluida en esta carpeta.

## Contenido

1. [Instalación y primer inicio](#1-instalación-y-primer-inicio)
2. [Partes de la ventana](#2-partes-de-la-ventana)
3. [Recorrido rápido](#3-recorrido-rápido)
4. [Preparar una pieza](#4-preparar-una-pieza)
5. [Revisar el programa](#5-revisar-el-programa)
6. [Sustrato](#6-sustrato)
7. [Rutina de limpieza](#7-rutina-de-limpieza)
8. [Muñeca de 2 ejes](#8-muñeca-de-2-ejes)
9. [Simular y exportar](#9-simular-y-exportar)
10. [Conectar un controlador](#10-conectar-un-controlador)
11. [Proyectos](#11-proyectos)
12. [Navegación 3D y teclado](#12-navegación-3d-y-teclado)
13. [Referencia de cada control](#13-referencia-de-cada-control)
14. [Problemas frecuentes](#14-problemas-frecuentes)
15. [Seguridad, autoría y contacto](#15-seguridad-autoría-y-contacto)

## 1. Instalación y primer inicio

1. Descomprima el archivo `DT-WAAM-0.9.0-win-x64.zip` en una carpeta propia.
2. Abra `DT-WAAM.exe`. El programa todavía no tiene firma de código, por lo que Windows puede advertir que el editor es desconocido.
3. Lea las condiciones. La aplicación solo continúa si se aceptan.

<img src="img/condiciones.png" width="900" alt="Condiciones de uso al iniciar">

Para ejecutarla desde el código se necesita Node.js 22 o posterior: entre en `app` y ejecute `npm ci` y luego `npm start`.

## 2. Partes de la ventana

<img src="img/general.png" width="900" alt="Ventana principal">

- **Arriba:** proyectos, apariencia y PARO.
- **Izquierda:** vista 3D, posición de la punta, barra de reproducción y señales del proceso.
- **Derecha:** siete pestañas. Operación mueve la máquina; Preparar crea el programa; Proceso, Conexiones y Registro lo supervisan; Galería comparte piezas; Ajustes describe el equipo.

## 3. Recorrido rápido

1. En **Preparar / Ejemplos**, pulse **Cargar** en «Cilindro».
2. Pulse **Activar rutina de limpieza**.
3. Pulse el botón de iniciar en la barra de reproducción y suba la velocidad a ×20.
4. Observe que, al terminar cada capa, la pistola sube, la pieza se enfría, la grata gira y limpia el cordón.
5. Pulse **Exportar paquete de fabricación** para obtener el programa y su informe.

## 4. Preparar una pieza

1. En **Preparar → Pieza 3D**, abra un STL, 3MF, OBJ, AMF o STEP, o arrástrelo a la vista.
2. Revise el resumen. «Con defectos» significa que la reparación no alcanzó: corrija la pieza en el CAD.
3. Ajuste el tamaño por porcentaje o por lado mayor, u oprima **Ajustar al volumen**.
4. Oprima **Orientar para menos voladizo** si la pieza tiene salientes.
5. Escriba altura de capa, ancho de cordón y esperas, y oprima **Laminar y visualizar**.

También puede partir de un G-code, un script de Python o una forma paramétrica (muro, rectángulo, cilindro).


## 5. Revisar el programa

- El deslizador muestra las capas.
- La curva térmica compara la temperatura al iniciar cada capa con su límite. Si lo pasa, aumente la espera.
- El diagnóstico en rojo impide exportar y arrancar la máquina. Un clic lleva a la línea.


## 6. Sustrato

El material se deposita sobre una placa de acero de 9,525 mm (3/8") apoyada en la mesa ranurada. En **Preparar → Sustrato**, «Ajustar a la pieza» la dimensiona con el margen indicado y la centra. Si escribe un tamaño o una posición, queda fija. El origen Z de la pieza sube con el espesor. El diagnóstico avisa si se suelda fuera de la placa.


## 7. Rutina de limpieza

En **Preparar → Rutina de limpieza** pulse «Activar rutina de limpieza». La aplicación reescribe el programa cargado, sea una pieza 3D, una paramétrica, un script de Python o un G-code propio. En cada espera de la pistola (pausas de 2 s o más con el arco apagado), en cada cambio de capa y al terminar:

1. La pistola sube y espera a que la pieza baje a la temperatura indicada, 150 °C por defecto.
2. La grata, que va guardada a 90° detrás del carro, gira hacia el cordón y enciende su motor.
3. Recorre los cordones recién depositados, en el mismo orden y sentido.
4. Se apaga, vuelve a guardarse y la pistola sigue donde iba.

Al desactivarla, el programa vuelve a ser el original. El programa debe estar en milímetros y coordenadas absolutas (`G21 G90`).

**Orientación.** La grata tiene su propia muñeca: `U` la inclina y `V` la gira. En cordones verticales trabaja recta. Donde la pistola se inclinó, la grata copia esa inclinación, y la reduce si el borde de la copa tocaría el sustrato u otro cordón. En un filete trabaja del lado contrario: se inclina 12° hacia la placa para que las cerdas entren en el rincón.

**En el G-code** cada limpieza queda entre `(LIMPIEZA CON GRATA | ESPERA 45)` y `(FIN LIMPIEZA)`, con `M64 P0` y `M65 P0` para el motor. La espera lleva el tiempo que calcula el modelo: `G04 P22 (HASTA 150 C)`. Ese tiempo no está calibrado; confirme la temperatura con pirómetro.

**Alcance.** La grata está 207 mm detrás de la pistola y no llega a las piezas muy cercanas a Y = 0. El diagnóstico lo señala, igual que los choques de la copa o de su motor. Mida su posición real y escríbala en **Ajustes → Grata de limpieza**.


El efecto metalúrgico de limpiar o no cada capa, y sus límites según el material, se analiza en el [README principal](../README.md).

## 8. Muñeca de 2 ejes

En **Operación → Efector** elija «Soporte fijo» o «Muñeca de 2 ejes». C gira la pistola alrededor de la vertical y B la inclina. Las coordenadas del programa son siempre las de la punta del alambre; la aplicación calcula dónde deben estar los ejes y revisa sus límites y choques.

- **Filete:** en Paramétrico, la geometría «filete» suelda una placa vertical por ambos lados. Al generarla se monta la muñeca.
- **Piezas con pared inclinada:** «Inclinar la pistola con la pared» sigue la inclinación, hasta 45°. Donde la muñeca debe darse vuelta, el arco se apaga y se vuelve a encender.
- **G-code propio:** agregue `B` y `C` en grados, por ejemplo `G1 X20 Y5 B30 C90`.

El paquete exportado incluye dos programas: `programa.tap`, con la posición de la punta, y `programa_ejes.tap`, con la posición de los ejes, para controladores que no compensan la muñeca. Nunca use uno en lugar del otro.


## 9. Simular y exportar

- **Exportar paquete de fabricación** entrega el G-code, su huella, la firma y el informe.
- **Verificar paquete** dice si alguien lo modificó.
- **La barra bajo la vista 3D** imprime el programa en simulación. ×1 es el tiempo real del proceso. Con el control deslizante o las teclas `+` y `−` puede acelerar hasta ×100 en cualquier momento, sin detener la impresión; la barra espaciadora pausa y continúa.


## 10. Conectar un controlador

1. En **Ajustes**, escriba los límites, la pistola y las zonas de exclusión de su equipo.
2. En **Conexiones**, elija el protocolo y pruebe cada enlace. El contrato está en [INTERFAZ.md](../docs/INTERFAZ.md).
3. Practique antes con `npm run planta`, una máquina virtual que habla los cinco protocolos.
4. Corra cada programa nuevo en vacío, con el arco deshabilitado.

Un controlador que interpreta G-code recibe el programa en coordenadas de pieza: configure en él el mismo origen. Un PLC lo recibe punto a punto.


## 11. Proyectos

**Guardar proyecto** reúne pieza, programa y parámetros en un `.dtwaam`. Con contraseña queda cifrado; si la olvida, no se recupera.


## 12. Navegación 3D y teclado

| Acción | Cómo |
|---|---|
| Rotar | Botón izquierdo o central, o arrastrar el cubo |
| Desplazar | Botón derecho, o Ctrl + izquierdo |
| Acercar | Rueda, o Mayús + central |
| Vistas | Clic en una cara, arista o esquina del cubo; Ctrl + 1 a 7 |
| Vista inicial | Casita junto al cubo, o F6 |
| Ajustar a la pantalla | F, o doble clic central |
| Vista anterior | F5 |

| Tecla | Acción |
|---|---|
| Barra espaciadora | Iniciar, pausar o continuar la simulación |
| `+` y `-` | Cambiar la velocidad de reproducción |

## 13. Referencia de cada control

Esta sección explica los 212 controles de la aplicación. Cada número de la captura corresponde a una fila de la tabla.

### Barra superior

Está siempre visible. Muestra la fuente de datos (simulación o en línea), el estado de la máquina y el programa cargado.

<img src="img/cabecera.png" width="900" alt="Barra superior">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/cabecera_01.png" width="120" alt="Abrir proyecto"> | **Abrir proyecto** | Abre un archivo `.dtwaam` con la pieza, el programa y los parámetros guardados. Si está cifrado, pide la contraseña. |
| 2 | <img src="img/controles/cabecera_02.png" width="139" alt="Guardar proyecto"> | **Guardar proyecto** | Guarda pieza, programa y parámetros en un solo archivo. Se puede proteger con contraseña; si se olvida, no hay forma de recuperarla. |
| 3 | <img src="img/controles/cabecera_03.png" width="125" alt="Modo oscuro / Modo claro"> | **Modo oscuro / Modo claro** | Cambia los colores de la interfaz y de la vista 3D. |
| 4 | <img src="img/controles/cabecera_04.png" width="85" alt="PARO"> | **PARO** | Solicita la detención inmediata: apaga el arco y la grata y detiene los ejes. Es una solicitud por software y **no sustituye** el paro de emergencia cableado. |

### Vista 3D

Muestra la máquina, el sustrato, la trayectoria y los cordones depositados. Arriba a la izquierda se leen la posición de la punta, la línea y capa en curso, y la postura de la grata.

<img src="img/vista.png" width="900" alt="Vista 3D">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/vista_01.png" width="69" alt="Ajustar"> | **Ajustar** | Encuadra toda la máquina. Teclas: F, o doble clic con el botón central. |
| 2 | <img src="img/controles/vista_02.png" width="75" alt="Anterior"> | **Anterior** | Vuelve a la vista anterior. Tecla F5. |
| 3 | <img src="img/controles/vista_03.png" width="96" alt="Ortográfica"> | **Ortográfica** | Alterna entre proyección ortográfica, útil para medir a la vista, y perspectiva. |
| 4 | <img src="img/controles/vista_04.png" width="65" alt="Seguir"> | **Seguir** | La cámara acompaña la punta de la pistola durante el movimiento. |
| 5 | <img src="img/controles/vista_05.png" width="97" alt="Translúcida"> | **Translúcida** | Vuelve transparente la estructura para ver la pieza a través del pórtico. |
| 6 | <img src="img/controles/vista_06.png" width="97" alt="Mecanismo"> | **Mecanismo** | Pinta cada conjunto móvil de un color: base, pórtico, viga, carro, muñeca y grata. |
| 7 | <img src="img/controles/vista_07.png" width="80" alt="Rueda ⇅"> | **Rueda ⇅** | Invierte el sentido del zoom con la rueda del ratón. |
| 8 | <img src="img/controles/vista_08.png" width="34" alt="Vista inicial"> | **Vista inicial** | Restablece la vista de partida. Tecla F6. |
| 9 | <img src="img/controles/vista_09.png" width="136" alt="Cubo de vistas"> | **Cubo de vistas** | Clic en una cara, arista o esquina para orientar la vista. También se puede arrastrar para rotar. |

### Barra de reproducción

Aparece cuando hay un programa cargado en simulación. La velocidad ×1 corresponde al tiempo real del proceso.

<img src="img/reproduccion.png" width="800" alt="Barra de reproducción">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/reproduccion_01.png" width="46" alt="Iniciar / Pausar"> | **Iniciar / Pausar** | Comienza la impresión simulada, la pausa o la continúa. Tecla: barra espaciadora. |
| 2 | <img src="img/controles/reproduccion_02.png" width="38" alt="Detener"> | **Detener** | Termina la simulación y deja la máquina en espera. |
| 3 | <img src="img/controles/reproduccion_03.png" width="34" alt="Más lento"> | **Más lento** | Reduce la velocidad de reproducción. Tecla `-`. |
| 4 | <img src="img/controles/reproduccion_04.png" width="118" alt="Velocidad"> | **Velocidad** | Control deslizante de ×1 a ×100. Se puede mover durante la impresión sin interrumpirla. |
| 5 | <img src="img/controles/reproduccion_05.png" width="34" alt="Más rápido"> | **Más rápido** | Aumenta la velocidad de reproducción. Tecla `+`. |

### Operación / Movimiento manual

Actúa sobre la conexión activa: la simulación o la máquina real. Todo movimiento se compara con los recorridos de la máquina antes de ejecutarse.

<img src="img/operacion_manual.png" width="479" alt="Operación / Movimiento manual">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/operacion_manual_01.png" width="74" alt="0.1 mm"> | **0.1 mm** | Fija en 0.1 mm la distancia que avanza cada pulsación de los ejes. |
| 2 | <img src="img/controles/operacion_manual_02.png" width="64" alt="1 mm"> | **1 mm** | Fija en 1 mm la distancia que avanza cada pulsación de los ejes. |
| 3 | <img src="img/controles/operacion_manual_03.png" width="72" alt="10 mm"> | **10 mm** | Fija en 10 mm la distancia que avanza cada pulsación de los ejes. |
| 4 | <img src="img/controles/operacion_manual_04.png" width="75" alt="50 mm"> | **50 mm** | Fija en 50 mm la distancia que avanza cada pulsación de los ejes. |
| 5 | <img src="img/controles/operacion_manual_05.png" width="94" alt="Y+"> | **Y+** | Mueve el pórtico hacia Y positivo la distancia elegida. |
| 6 | <img src="img/controles/operacion_manual_06.png" width="94" alt="Z+"> | **Z+** | Sube la pistola la distancia elegida. |
| 7 | <img src="img/controles/operacion_manual_07.png" width="94" alt="X−"> | **X−** | Mueve el carro hacia X negativo. |
| 8 | <img src="img/controles/operacion_manual_08.png" width="94" alt="X+"> | **X+** | Mueve el carro hacia X positivo. |
| 9 | <img src="img/controles/operacion_manual_09.png" width="94" alt="Y−"> | **Y−** | Mueve el pórtico hacia Y negativo. |
| 10 | <img src="img/controles/operacion_manual_10.png" width="94" alt="Z−"> | **Z−** | Baja la pistola. Úselo con pasos pequeños cerca de la pieza. |
| 11 | <img src="img/controles/operacion_manual_11.png" width="189" alt="Avance"> | **Avance** | Velocidad de los movimientos manuales, en mm/min. La aplicación la limita a la velocidad máxima de cada eje. |
| 12 | <img src="img/controles/operacion_manual_12.png" width="102" alt="Referenciar"> | **Referenciar** | Lleva los ejes a su origen. En una máquina real es el primer paso después de encender. |
| 13 | <img src="img/controles/operacion_manual_13.png" width="121" alt="Ir a X"> | **Ir a X** | Coordenada X de destino, en coordenadas de máquina. Vacío: ese eje no se mueve. |
| 14 | <img src="img/controles/operacion_manual_14.png" width="98" alt="Ir a Y"> | **Ir a Y** | Coordenada Y de destino. |
| 15 | <img src="img/controles/operacion_manual_15.png" width="97" alt="Ir a Z"> | **Ir a Z** | Coordenada Z de destino. |
| 16 | <img src="img/controles/operacion_manual_16.png" width="40" alt="Ir"> | **Ir** | Ejecuta el movimiento a las coordenadas escritas. |

### Operación / Efector

Elige cómo va montada la pistola. Al cambiar de efector hay que volver a laminar la pieza.

<img src="img/operacion_efector.png" width="479" alt="Operación / Efector">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/operacion_efector_01.png" width="230" alt="Soporte fijo"> | **Soporte fijo** | Pistola vertical, tres ejes X, Y, Z. |
| 2 | <img src="img/controles/operacion_efector_02.png" width="230" alt="Muñeca de 2 ejes"> | **Muñeca de 2 ejes** | Agrega la inclinación B y el giro C. Permite soldar filetes y seguir paredes inclinadas. |
| 3 | <img src="img/controles/operacion_efector_03.png" width="181" alt="B, inclinación"> | **B, inclinación** | Ángulo de inclinación de la pistola respecto a la vertical, en grados. |
| 4 | <img src="img/controles/operacion_efector_04.png" width="141" alt="C, giro"> | **C, giro** | Giro de la pistola alrededor de la vertical, en grados. |
| 5 | <img src="img/controles/operacion_efector_05.png" width="62" alt="Girar"> | **Girar** | Lleva la muñeca a los ángulos escritos. X, Y y Z se compensan para que la punta del alambre no se mueva. |

### Operación / Programa y proceso

Ejecuta el programa cargado. Con una máquina real, Iniciar exige un programa sin errores y confirmar una lista de verificación.

<img src="img/operacion_programa.png" width="479" alt="Operación / Programa y proceso">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/operacion_programa_01.png" width="71" alt="Iniciar"> | **Iniciar** | Ejecuta el programa desde el principio. |
| 2 | <img src="img/controles/operacion_programa_02.png" width="74" alt="Pausar"> | **Pausar** | Detiene el movimiento y apaga el arco, conservando la posición en el programa. |
| 3 | <img src="img/controles/operacion_programa_03.png" width="91" alt="Reanudar"> | **Reanudar** | Continúa desde donde se pausó. |
| 4 | <img src="img/controles/operacion_programa_04.png" width="81" alt="Detener"> | **Detener** | Termina la ejecución. Para repetir hay que iniciar de nuevo. |
| 5 | <img src="img/controles/operacion_programa_05.png" width="105" alt="Restablecer"> | **Restablecer** | Borra el estado de alarma o de paro después de corregir la causa. |
| 6 | <img src="img/controles/operacion_programa_06.png" width="145" alt="Voltaje"> | **Voltaje** | Consigna de voltaje de la fuente, en V. |
| 7 | <img src="img/controles/operacion_programa_07.png" width="183" alt="Alambre"> | **Alambre** | Velocidad de alimentación de alambre, en m/min. |
| 8 | <img src="img/controles/operacion_programa_08.png" width="75" alt="Aplicar"> | **Aplicar** | Envía las dos consignas. Se rechazan si salen de los límites de Ajustes. |

### Preparar / Ejemplos

Las cinco pestañas eligen de dónde sale el programa. Las ocho piezas de ejemplo son las que se analizan en el README principal.

<img src="img/preparar_origen.png" width="479" alt="Preparar / Ejemplos">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/preparar_origen_01.png" width="98" alt="Ejemplos"> | **Ejemplos** | Programas y piezas listos para probar. |
| 2 | <img src="img/controles/preparar_origen_02.png" width="98" alt="Pieza 3D"> | **Pieza 3D** | Importa un modelo y lo lamina. |
| 3 | <img src="img/controles/preparar_origen_03.png" width="98" alt="G-code"> | **G-code** | Editor de programas propios. |
| 4 | <img src="img/controles/preparar_origen_04.png" width="98" alt="Python"> | **Python** | Genera el programa con un script. |
| 5 | <img src="img/controles/preparar_origen_05.png" width="97" alt="Paramétrico"> | **Paramétrico** | Genera muros, rectángulos, cilindros y filetes a partir de medidas. |
| 6 | <img src="img/controles/preparar_origen_06.png" width="75" alt="Cargar"> | **Cargar** | Abre el ejemplo: lamina la pieza, ejecuta el script o carga el G-code, y lo muestra en 3D. |

### Preparar / Pieza 3D

Importa STL, 3MF, OBJ, AMF o STEP. La malla se repara al abrirla y el resumen avisa si quedan defectos.

<img src="img/preparar_pieza.png" width="479" alt="Preparar / Pieza 3D">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/preparar_pieza_01.png" width="113" alt="Abrir pieza"> | **Abrir pieza** | Elige el archivo. También se puede arrastrar a la vista 3D. |
| 2 | <img src="img/controles/preparar_pieza_02.png" width="227" alt="Escala"> | **Escala** | Tamaño en porcentaje del original. |
| 3 | <img src="img/controles/preparar_pieza_03.png" width="227" alt="Lado mayor"> | **Lado mayor** | Tamaño por la dimensión más larga, en mm. Se actualiza junto con la escala. |
| 4 | <img src="img/controles/preparar_pieza_04.png" width="227" alt="Giro en X"> | **Giro en X** | Gira la pieza alrededor de X, en grados. |
| 5 | <img src="img/controles/preparar_pieza_05.png" width="227" alt="Giro en Y"> | **Giro en Y** | Gira la pieza alrededor de Y. |
| 6 | <img src="img/controles/preparar_pieza_06.png" width="227" alt="Giro en Z"> | **Giro en Z** | Gira la pieza sobre la mesa. |
| 7 | <img src="img/controles/preparar_pieza_07.png" width="213" alt="Orientar para menos voladizo"> | **Orientar para menos voladizo** | Prueba las caras más grandes como base y elige la que deja menos superficie en voladizo. |
| 8 | <img src="img/controles/preparar_pieza_08.png" width="181" alt="Apoyar en la cara mayor"> | **Apoyar en la cara mayor** | Apoya la pieza sobre su cara plana de mayor área. |
| 9 | <img src="img/controles/preparar_pieza_09.png" width="165" alt="Holgura"> | **Holgura** | Distancia libre que se conserva respecto a los límites de la máquina, en mm. |
| 10 | <img src="img/controles/preparar_pieza_10.png" width="145" alt="Ajustar al volumen"> | **Ajustar al volumen** | Escala la pieza al mayor tamaño que cabe en la máquina. |
| 11 | <img src="img/controles/preparar_pieza_11.png" width="107" alt="Solo reducir"> | **Solo reducir** | Impide que «Ajustar al volumen» agrande piezas que ya caben. |

### Preparar / Parámetros de laminado

Convierten la pieza en cordones. Los valores de fábrica son de demostración: use los de su procedimiento.

<img src="img/preparar_laminado.png" width="479" alt="Preparar / Parámetros de laminado">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/preparar_laminado_01.png" width="227" alt="Altura de capa"> | **Altura de capa** | Espesor de cada capa, en mm. Debe coincidir con la altura real del cordón. |
| 2 | <img src="img/controles/preparar_laminado_02.png" width="227" alt="Z 1.ª capa"> | **Z 1.ª capa** | Altura de la punta sobre el sustrato en la primera capa. |
| 3 | <img src="img/controles/preparar_laminado_03.png" width="227" alt="Ancho de cordón"> | **Ancho de cordón** | Ancho real del cordón. Define los perímetros y el relleno. |
| 4 | <img src="img/controles/preparar_laminado_04.png" width="227" alt="Perímetros"> | **Perímetros** | Número de contornos concéntricos por capa. |
| 5 | <img src="img/controles/preparar_laminado_05.png" width="227" alt="Relleno lineal"> | **Relleno lineal** | Llena el interior con cordones paralelos. |
| 6 | <img src="img/controles/preparar_laminado_06.png" width="227" alt="Solape"> | **Solape** | Fracción de superposición entre cordones vecinos, de 0 a 0,6. |
| 7 | <img src="img/controles/preparar_laminado_07.png" width="227" alt="Ángulo de relleno"> | **Ángulo de relleno** | Dirección del relleno en la primera capa. Se alterna 90° en la siguiente. |
| 8 | <img src="img/controles/preparar_laminado_08.png" width="227" alt="Cordón respecto al borde"> | **Cordón respecto al borde** | Interior: el cordón queda dentro del contorno de la pieza. Centrado: su eje va sobre el contorno. |
| 9 | <img src="img/controles/preparar_laminado_09.png" width="227" alt="Avance soldadura"> | **Avance soldadura** | Velocidad de la pistola con arco, en mm/min. |
| 10 | <img src="img/controles/preparar_laminado_10.png" width="227" alt="Voltaje"> | **Voltaje** | Consigna que se escribe en el programa. |
| 11 | <img src="img/controles/preparar_laminado_11.png" width="227" alt="Alambre"> | **Alambre** | Velocidad de alimentación de alambre. |
| 12 | <img src="img/controles/preparar_laminado_12.png" width="227" alt="Espera al encender"> | **Espera al encender** | Pausa con arco para formar el baño antes de avanzar. |
| 13 | <img src="img/controles/preparar_laminado_13.png" width="227" alt="Retroceso final"> | **Retroceso final** | Longitud que la pistola regresa al terminar, para llenar el cráter. |
| 14 | <img src="img/controles/preparar_laminado_14.png" width="227" alt="Espera entre capas"> | **Espera entre capas** | Tiempo de enfriamiento sin arco. Con la rutina de limpieza activa, la reemplaza la espera por temperatura. |
| 15 | <img src="img/controles/preparar_laminado_15.png" width="227" alt="Espera entre trayectorias"> | **Espera entre trayectorias** | Pausa entre cordones separados de una misma capa. |
| 16 | <img src="img/controles/preparar_laminado_16.png" width="227" alt="Z de espera"> | **Z de espera** | Altura a la que sube la pistola mientras espera. |
| 17 | <img src="img/controles/preparar_laminado_17.png" width="227" alt="Salto entre trayectorias"> | **Salto entre trayectorias** | Altura que sube entre dos cordones. |
| 18 | <img src="img/controles/preparar_laminado_18.png" width="227" alt="Inclinar la pistola con la pared"> | **Inclinar la pistola con la pared** | Con la muñeca montada, alinea la pistola con la pared de la pieza, hasta 45°. |
| 19 | <img src="img/controles/preparar_laminado_19.png" width="227" alt="Voladizo admisible"> | **Voladizo admisible** | Ángulo desde el cual se avisa que el cordón puede descolgarse. |
| 20 | <img src="img/controles/preparar_laminado_20.png" width="227" alt="Alternar sentido por capa"> | **Alternar sentido por capa** | Invierte el recorrido en cada capa para repartir el calor. |
| 21 | <img src="img/controles/preparar_laminado_21.png" width="227" alt="Rotar el punto de inicio"> | **Rotar el punto de inicio** | Cambia el lugar de arranque en cada capa y evita acumular cráteres. |
| 22 | <img src="img/controles/preparar_laminado_22.png" width="157" alt="Laminar y visualizar"> | **Laminar y visualizar** | Genera el programa, lo revisa y lo muestra. |
| 23 | <img src="img/controles/preparar_laminado_23.png" width="117" alt="Mostrar pieza"> | **Mostrar pieza** | Muestra u oculta el sólido sobre las trayectorias. |

### Preparar / G-code

Editor con números de línea. Un clic en un mensaje del diagnóstico lleva a la línea correspondiente.

<img src="img/preparar_gcode.png" width="479" alt="Preparar / G-code">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/preparar_gcode_01.png" width="122" alt="Abrir archivo"> | **Abrir archivo** | Carga un programa `.tap`, `.nc` o `.gcode`. |
| 2 | <img src="img/controles/preparar_gcode_02.png" width="94" alt="Visualizar"> | **Visualizar** | Interpreta el texto del editor, lo revisa y lo muestra en 3D. |
| 3 | <img src="img/controles/preparar_gcode_03.png" width="96" alt="Descargar"> | **Descargar** | Guarda el texto tal como está. Para fabricar use el paquete de fabricación, que incluye revisión y huella. |
| 4 | <img src="img/controles/preparar_gcode_04.png" width="230" alt="Editor"> | **Editor** | Texto del programa en coordenadas de pieza: Z0 es la superficie del sustrato. |

### Preparar / Python

Todo lo que el script imprime con `print()` se interpreta como G-code. El módulo `waam` incluye funciones de ayuda.

<img src="img/preparar_python.png" width="479" alt="Preparar / Python">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/preparar_python_01.png" width="187" alt="Motor"> | **Motor** | Integrado: se ejecuta aislado, sin acceso a archivos ni a la red. Python del equipo: requiere autorizarlo en Ajustes. |
| 2 | <img src="img/controles/preparar_python_02.png" width="95" alt="Abrir .py"> | **Abrir .py** | Carga un script. |
| 3 | <img src="img/controles/preparar_python_03.png" width="158" alt="Ejecutar y visualizar"> | **Ejecutar y visualizar** | Ejecuta el script y muestra el programa resultante. |
| 4 | <img src="img/controles/preparar_python_04.png" width="104" alt="Guardar .py"> | **Guardar .py** | Descarga el script del editor. |
| 5 | <img src="img/controles/preparar_python_05.png" width="230" alt="Editor"> | **Editor** | Código del script. |

### Preparar / Paramétrico

Solo se muestran los campos que aplican a la geometría elegida.

<img src="img/preparar_parametrico.png" width="479" alt="Preparar / Paramétrico">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/preparar_parametrico_01.png" width="227" alt="Geometría"> | **Geometría** | Muro, rectángulo, cilindro o filete en T. |
| 2 | <img src="img/controles/preparar_parametrico_02.png" width="227" alt="Dirección del muro"> | **Dirección del muro** | Eje en que corre el muro. |
| 3 | <img src="img/controles/preparar_parametrico_03.png" width="227" alt="Largo"> | **Largo** | Largo de la pieza, en mm. |
| 4 | <img src="img/controles/preparar_parametrico_04.png" width="227" alt="Ancho"> | **Ancho** | Ancho del rectángulo, en mm. |
| 5 | <img src="img/controles/preparar_parametrico_05.png" width="227" alt="Diámetro"> | **Diámetro** | Diámetro del cilindro, en mm. |
| 6 | <img src="img/controles/preparar_parametrico_06.png" width="227" alt="Capas"> | **Capas** | Número de capas. |
| 7 | <img src="img/controles/preparar_parametrico_07.png" width="227" alt="Altura de capa"> | **Altura de capa** | Espesor de cada capa. |
| 8 | <img src="img/controles/preparar_parametrico_08.png" width="227" alt="Z 1.ª capa"> | **Z 1.ª capa** | Altura de la punta en la primera capa. |
| 9 | <img src="img/controles/preparar_parametrico_09.png" width="227" alt="Cordones por capa"> | **Cordones por capa** | Cordones paralelos o concéntricos en cada capa. |
| 10 | <img src="img/controles/preparar_parametrico_10.png" width="227" alt="Paso lateral"> | **Paso lateral** | Distancia entre cordones vecinos. |
| 11 | <img src="img/controles/preparar_parametrico_11.png" width="227" alt="Centro X"> | **Centro X** | Posición de la pieza respecto al origen. |
| 12 | <img src="img/controles/preparar_parametrico_12.png" width="227" alt="Centro Y"> | **Centro Y** | Posición de la pieza respecto al origen. |
| 13 | <img src="img/controles/preparar_parametrico_13.png" width="227" alt="Avance soldadura"> | **Avance soldadura** | Velocidad con arco. |
| 14 | <img src="img/controles/preparar_parametrico_14.png" width="227" alt="Retiro en Z"> | **Retiro en Z** | Altura que sube la pistola entre cordones. |
| 15 | <img src="img/controles/preparar_parametrico_15.png" width="227" alt="Voltaje"> | **Voltaje** | Consigna de voltaje. |
| 16 | <img src="img/controles/preparar_parametrico_16.png" width="227" alt="Alambre"> | **Alambre** | Alimentación de alambre. |
| 17 | <img src="img/controles/preparar_parametrico_17.png" width="227" alt="Espera al encender"> | **Espera al encender** | Pausa con arco al inicio. |
| 18 | <img src="img/controles/preparar_parametrico_18.png" width="227" alt="Llenado de cráter"> | **Llenado de cráter** | Pausa con arco al final. |
| 19 | <img src="img/controles/preparar_parametrico_19.png" width="227" alt="Retroceso final"> | **Retroceso final** | Regreso de la pistola al terminar. |
| 20 | <img src="img/controles/preparar_parametrico_20.png" width="227" alt="Espera entre capas"> | **Espera entre capas** | Enfriamiento sin arco. |
| 21 | <img src="img/controles/preparar_parametrico_21.png" width="227" alt="Filete: espesor de la placa"> | **Filete: espesor de la placa** | Espesor de la placa vertical ya montada. |
| 22 | <img src="img/controles/preparar_parametrico_22.png" width="227" alt="Filete: alto de la placa"> | **Filete: alto de la placa** | Alto de la placa vertical. Interviene en la revisión de choques. |
| 23 | <img src="img/controles/preparar_parametrico_23.png" width="227" alt="Filete: inclinación"> | **Filete: inclinación** | Ángulo de la pistola respecto a la vertical. |
| 24 | <img src="img/controles/preparar_parametrico_24.png" width="227" alt="Alternar sentido por capa"> | **Alternar sentido por capa** | Invierte el recorrido en cada capa. |
| 25 | <img src="img/controles/preparar_parametrico_25.png" width="227" alt="Rotar el punto de inicio"> | **Rotar el punto de inicio** | Cambia el punto de arranque en cada capa. |
| 26 | <img src="img/controles/preparar_parametrico_26.png" width="157" alt="Generar y visualizar"> | **Generar y visualizar** | Crea el programa. Con «filete» monta la muñeca automáticamente. |

### Preparar / Rutina de limpieza y sustrato

La rutina de limpieza reescribe cualquier programa cargado. El sustrato es la placa sobre la que se deposita.

<img src="img/preparar_limpieza.png" width="479" alt="Preparar / Rutina de limpieza y sustrato">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/preparar_limpieza_01.png" width="191" alt="Activar rutina de limpieza"> | **Activar rutina de limpieza** | Agrega o quita la limpieza con grata en cada espera. Al desactivarla se recupera el programa original. |
| 2 | <img src="img/controles/preparar_limpieza_02.png" width="214" alt="Limpiar al bajar a"> | **Limpiar al bajar a** | Temperatura de la pieza que habilita la limpieza, en °C. |
| 3 | <img src="img/controles/preparar_limpieza_03.png" width="100" alt="Placa base"> | **Placa base** | Incluye el sustrato en la vista, en el origen Z y en la revisión de choques. |
| 4 | <img src="img/controles/preparar_limpieza_04.png" width="138" alt="Ajustar a la pieza"> | **Ajustar a la pieza** | Dimensiona y centra la placa automáticamente. |
| 5 | <img src="img/controles/preparar_limpieza_05.png" width="227" alt="Largo en X"> | **Largo en X** | Largo de la placa. Al escribirlo se desactiva el ajuste automático. |
| 6 | <img src="img/controles/preparar_limpieza_06.png" width="227" alt="Ancho en Y"> | **Ancho en Y** | Ancho de la placa. |
| 7 | <img src="img/controles/preparar_limpieza_07.png" width="227" alt="Centro X en máquina"> | **Centro X en máquina** | Posición del centro de la placa. |
| 8 | <img src="img/controles/preparar_limpieza_08.png" width="227" alt="Centro Y en máquina"> | **Centro Y en máquina** | Posición del centro de la placa. |
| 9 | <img src="img/controles/preparar_limpieza_09.png" width="227" alt="Espesor"> | **Espesor** | Espesor de la placa. Mueve el origen Z de la pieza. |
| 10 | <img src="img/controles/preparar_limpieza_10.png" width="227" alt="Margen alrededor"> | **Margen alrededor** | Placa libre alrededor de la pieza en el ajuste automático. |

### Preparar / Pieza en la mesa, revisión y exportación

Ubica la pieza, permite revisar capa por capa y entrega el paquete de fabricación.

<img src="img/preparar_mesa.png" width="479" alt="Preparar / Pieza en la mesa, revisión y exportación">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/preparar_mesa_01.png" width="98" alt="Origen X"> | **Origen X** | Origen de pieza (G54) en coordenadas de máquina. |
| 2 | <img src="img/controles/preparar_mesa_02.png" width="98" alt="Origen Y"> | **Origen Y** | Origen de pieza en Y. |
| 3 | <img src="img/controles/preparar_mesa_03.png" width="97" alt="Origen Z"> | **Origen Z** | Altura de la superficie del sustrato. |
| 4 | <img src="img/controles/preparar_mesa_04.png" width="75" alt="Aplicar"> | **Aplicar** | Mueve la pieza al origen escrito y repite la revisión. |
| 5 | <img src="img/controles/preparar_mesa_05.png" width="78" alt="Centrar"> | **Centrar** | Centra la pieza en el área de trabajo. |
| 6 | <img src="img/controles/preparar_mesa_06.png" width="230" alt="Capa"> | **Capa** | Deslizador para mostrar el programa hasta la capa elegida. |
| 7 | <img src="img/controles/preparar_mesa_07.png" width="124" alt="Solo esta capa"> | **Solo esta capa** | Oculta las demás capas. |
| 8 | <img src="img/controles/preparar_mesa_08.png" width="138" alt="Desplazamientos"> | **Desplazamientos** | Muestra u oculta los movimientos sin arco. |
| 9 | <img src="img/controles/preparar_mesa_09.png" width="131" alt="Encuadrar pieza"> | **Encuadrar pieza** | Acerca la vista a la pieza. |
| 10 | <img src="img/controles/preparar_mesa_10.png" width="230" alt="Exportar paquete de fabricación"> | **Exportar paquete de fabricación** | Entrega un zip con el G-code, el informe, la huella SHA-256 y la firma. Con errores en el diagnóstico, no exporta. |
| 11 | <img src="img/controles/preparar_mesa_11.png" width="149" alt="Verificar paquete"> | **Verificar paquete** | Comprueba si un paquete fue modificado después de exportarse. |

### Proceso

Tendencias de los últimos dos minutos e indicadores de la sesión: tiempo de arco, material, energía y disponibilidad.

<img src="img/proceso.png" width="479" alt="Proceso">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/proceso_01.png" width="160" alt="Reiniciar indicadores"> | **Reiniciar indicadores** | Pone en cero los indicadores de la sesión. |
| 2 | <img src="img/controles/proceso_02.png" width="167" alt="Exportar historial CSV"> | **Exportar historial CSV** | Descarga todas las señales registradas, una fila por muestra. |

### Galería / Buscar y abrir

Piezas compartidas, con su autor y su licencia.

<img src="img/galeria.png" width="479" alt="Galería / Buscar y abrir">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/galeria_01.png" width="230" alt="Buscar"> | **Buscar** | Filtra por nombre, etiqueta, material o máquina. |
| 2 | <img src="img/controles/galeria_02.png" width="167" alt="Buscar piezas nuevas"> | **Buscar piezas nuevas** | Consulta el catálogo en internet. Solo se conecta al pulsarlo. |
| 3 | <img src="img/controles/galeria_03.png" width="93" alt="Ver en 3D"> | **Ver en 3D** | Carga la pieza en Preparar. |
| 4 | <img src="img/controles/galeria_04.png" width="92" alt="Comentar"> | **Comentar** | Abre las discusiones del repositorio en el navegador. |
| 5 | <img src="img/controles/galeria_05.png" width="95" alt="Denunciar"> | **Denunciar** | Abre el formulario para pedir el retiro de una pieza. |

### Galería / Publicar una pieza

Prepara un archivo con la malla sin metadatos y su ficha. Nada se envía desde la aplicación.

<img src="img/galeria_publicar.png" width="479" alt="Galería / Publicar una pieza">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/galeria_publicar_01.png" width="227" alt="Título"> | **Título** | Nombre de la pieza. |
| 2 | <img src="img/controles/galeria_publicar_02.png" width="227" alt="Autor"> | **Autor** | Nombre con el que se publicará. |
| 3 | <img src="img/controles/galeria_publicar_03.png" width="227" alt="Material"> | **Material** | Material de aporte previsto. |
| 4 | <img src="img/controles/galeria_publicar_04.png" width="227" alt="Máquina"> | **Máquina** | Equipo en que se fabricó o se piensa fabricar. |
| 5 | <img src="img/controles/galeria_publicar_05.png" width="230" alt="Etiquetas"> | **Etiquetas** | Palabras de búsqueda separadas por coma. |
| 6 | <img src="img/controles/galeria_publicar_06.png" width="230" alt="Descripción"> | **Descripción** | Para qué sirve y qué debe saber quien la use. |
| 7 | <img src="img/controles/galeria_publicar_07.png" width="227" alt="Licencia"> | **Licencia** | Condiciones de uso de la pieza. Obligatoria. |
| 8 | <img src="img/controles/galeria_publicar_08.png" width="230" alt="Declaración de derechos"> | **Declaración de derechos** | Confirma que la pieza es propia o que hay permiso. |
| 9 | <img src="img/controles/galeria_publicar_09.png" width="230" alt="Declaración de uso legal"> | **Declaración de uso legal** | Confirma que no es un arma ni un componente controlado. |
| 10 | <img src="img/controles/galeria_publicar_10.png" width="230" alt="Declaración de publicidad"> | **Declaración de publicidad** | Acepta que la malla y la ficha serán públicas. |
| 11 | <img src="img/controles/galeria_publicar_11.png" width="163" alt="Preparar publicación"> | **Preparar publicación** | Genera el archivo para adjuntar. |
| 12 | <img src="img/controles/galeria_publicar_12.png" width="191" alt="Abrir formulario"> | **Abrir formulario** | Abre el formulario de publicación en el navegador. |

### Conexiones / Fuente de datos y servicios

Se elige con qué se comunica el gemelo: simulación, ROS 2, MQTT, OPC UA, Modbus TCP o Node-RED. Cada conexión admite varios enlaces por prioridad, por ejemplo cable y Wi-Fi.

<img src="img/conexiones.png" width="479" alt="Conexiones / Fuente de datos y servicios">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/conexiones_01.png" width="230" alt="Lista de conexiones"> | **Lista de conexiones** | Clic para ver o editar sus datos. El punto verde indica la conexión activa. |
| 2 | <img src="img/controles/conexiones_02.png" width="152" alt="Nombre del enlace"> | **Nombre del enlace** | Identifica el enlace en los registros. |
| 3 | <img src="img/controles/conexiones_03.png" width="151" alt="Dirección"> | **Dirección** | IP o nombre del controlador. |
| 4 | <img src="img/controles/conexiones_04.png" width="78" alt="Puerto"> | **Puerto** | Puerto del servicio. |
| 5 | <img src="img/controles/conexiones_05.png" width="69" alt="Probar"> | **Probar** | Comprueba si el enlace responde y mide la latencia, sin activar la conexión. |
| 6 | <img src="img/controles/conexiones_06.png" width="230" alt="Opciones del protocolo"> | **Opciones del protocolo** | Temas MQTT, nodos OPC UA o registros Modbus, en formato JSON. |
| 7 | <img src="img/controles/conexiones_07.png" width="153" alt="Usar esta conexión"> | **Usar esta conexión** | Cambia la fuente de datos y control. En la conexión activa el botón dice «Reconectar». |
| 8 | <img src="img/controles/conexiones_08.png" width="81" alt="Guardar"> | **Guardar** | Guarda los datos sin cambiar de conexión. |
| 9 | <img src="img/controles/conexiones_09.png" width="230" alt="Monitoreo remoto por la red local"> | **Monitoreo remoto por la red local** | Permite observar el gemelo desde otro equipo de la red. Desactivado de fábrica. |
| 10 | <img src="img/controles/conexiones_10.png" width="230" alt="Token para control remoto"> | **Token para control remoto** | Clave de 16 caracteres o más. Sin ella, los demás equipos solo observan. |
| 11 | <img src="img/controles/conexiones_11.png" width="227" alt="Generar token"> | **Generar token** | Crea una clave aleatoria. |
| 12 | <img src="img/controles/conexiones_12.png" width="227" alt="Broker MQTT integrado"> | **Broker MQTT integrado** | Inicia un servidor MQTT dentro de la aplicación, para no instalar otro. |
| 13 | <img src="img/controles/conexiones_13.png" width="227" alt="Puerto"> | **Puerto** | Puerto del servidor MQTT integrado. |

### Registro

Alarmas activas, contadores de uso y eventos.

<img src="img/registro.png" width="479" alt="Registro">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/registro_01.png" width="181" alt="Registrar mantenimiento"> | **Registrar mantenimiento** | Anota que se hizo el mantenimiento de ese componente y reinicia su contador. |

### Ajustes / Perfil y límites del equipo

Los límites son duros: un programa que los exceda no se puede exportar ni iniciar.

<img src="img/ajustes_limites.png" width="479" alt="Ajustes / Perfil y límites del equipo">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/ajustes_limites_01.png" width="225" alt="Nombre"> | **Nombre** | Aparece en los informes de fabricación. |
| 2 | <img src="img/controles/ajustes_limites_02.png" width="228" alt="Institución"> | **Institución** | Aparece en los informes de fabricación. |
| 3 | <img src="img/controles/ajustes_limites_03.png" width="227" alt="Voltaje mínimo"> | **Voltaje mínimo** | Menor voltaje admitido. |
| 4 | <img src="img/controles/ajustes_limites_04.png" width="227" alt="Voltaje máximo"> | **Voltaje máximo** | Mayor voltaje admitido. |
| 5 | <img src="img/controles/ajustes_limites_05.png" width="227" alt="Alambre mínimo"> | **Alambre mínimo** | Menor alimentación admitida. |
| 6 | <img src="img/controles/ajustes_limites_06.png" width="227" alt="Alambre máximo"> | **Alambre máximo** | Mayor alimentación admitida. |
| 7 | <img src="img/controles/ajustes_limites_07.png" width="227" alt="Avance máximo con arco"> | **Avance máximo con arco** | Mayor velocidad de soldadura. |
| 8 | <img src="img/controles/ajustes_limites_08.png" width="227" alt="Corriente máxima"> | **Corriente máxima** | Sobre este valor se activa una alarma. |
| 9 | <img src="img/controles/ajustes_limites_09.png" width="227" alt="Temperatura entre pasadas"> | **Temperatura entre pasadas** | El diagnóstico avisa si una capa empieza más caliente. |
| 10 | <img src="img/controles/ajustes_limites_10.png" width="227" alt="Temperatura máxima"> | **Temperatura máxima** | Sobre este valor se activa una alarma. |

### Ajustes / Pistola, muñeca y grata

Medidas usadas en la cinemática y en la revisión de choques. Deben medirse en la máquina.

<img src="img/ajustes_pistola.png" width="479" alt="Ajustes / Pistola, muñeca y grata">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/ajustes_pistola_01.png" width="227" alt="Radio de boquilla"> | **Radio de boquilla** | Radio exterior de la boquilla. |
| 2 | <img src="img/controles/ajustes_pistola_02.png" width="227" alt="Boquilla sobre la punta"> | **Boquilla sobre la punta** | Distancia entre la punta del alambre y la boquilla. |
| 3 | <img src="img/controles/ajustes_pistola_03.png" width="227" alt="Radio del cuerpo"> | **Radio del cuerpo** | Radio del cuerpo de la pistola. |
| 4 | <img src="img/controles/ajustes_pistola_04.png" width="227" alt="Cuerpo sobre la punta"> | **Cuerpo sobre la punta** | Altura a la que empieza el cuerpo. |
| 5 | <img src="img/controles/ajustes_pistola_05.png" width="227" alt="Del eje B a la punta"> | **Del eje B a la punta** | Largo de la muñeca, usado para compensar X, Y y Z. |
| 6 | <img src="img/controles/ajustes_pistola_06.png" width="227" alt="Punta bajo la del soporte fijo"> | **Punta bajo la del soporte fijo** | Cuánto más abajo queda la punta con la muñeca. |
| 7 | <img src="img/controles/ajustes_pistola_07.png" width="227" alt="Inclinación máxima B"> | **Inclinación máxima B** | Límite del eje B. |
| 8 | <img src="img/controles/ajustes_pistola_08.png" width="227" alt="Giro máximo C"> | **Giro máximo C** | Límite del eje C. |
| 9 | <img src="img/controles/ajustes_pistola_09.png" width="227" alt="Velocidad de giro de la muñeca"> | **Velocidad de giro de la muñeca** | Grados por segundo. |
| 10 | <img src="img/controles/ajustes_pistola_10.png" width="227" alt="Grata: desfase en X"> | **Grata: desfase en X** | Posición de la grata respecto a la punta. |
| 11 | <img src="img/controles/ajustes_pistola_11.png" width="227" alt="Grata: desfase en Y"> | **Grata: desfase en Y** | Distancia detrás de la pistola. |
| 12 | <img src="img/controles/ajustes_pistola_12.png" width="227" alt="Grata: altura sobre la punta"> | **Grata: altura sobre la punta** | Negativo: las cerdas quedan por debajo. |
| 13 | <img src="img/controles/ajustes_pistola_13.png" width="227" alt="Grata: radio"> | **Grata: radio** | Radio de la copa de alambre. |
| 14 | <img src="img/controles/ajustes_pistola_14.png" width="227" alt="Grata: del eje U a las cerdas"> | **Grata: del eje U a las cerdas** | Largo de la herramienta de limpieza. |
| 15 | <img src="img/controles/ajustes_pistola_15.png" width="227" alt="Grata: velocidad de giro"> | **Grata: velocidad de giro** | Grados por segundo de la muñeca de la grata. |

### Ajustes / Zonas, seguridad y privacidad

Todo queda en el equipo. La aplicación no envía estadísticas ni archivos.

<img src="img/ajustes_datos.png" width="479" alt="Ajustes / Zonas, seguridad y privacidad">

| N.º | Control | Nombre | Propósito |
|---|---|---|---|
| 1 | <img src="img/controles/ajustes_datos_01.png" width="138" alt="Datos de la zona"> | **Datos de la zona** | Nombre y límites mínimo y máximo de cada zona, en coordenadas de máquina. |
| 2 | <img src="img/controles/ajustes_datos_02.png" width="69" alt="Quitar zona"> | **Quitar zona** | Elimina la zona. |
| 3 | <img src="img/controles/ajustes_datos_03.png" width="115" alt="Agregar zona"> | **Agregar zona** | Declara una prensa, un sujetador o un sensor que la pistola no debe tocar. |
| 4 | <img src="img/controles/ajustes_datos_04.png" width="131" alt="Guardar ajustes"> | **Guardar ajustes** | Aplica límites, medidas y zonas, y repite la revisión del programa. |
| 5 | <img src="img/controles/ajustes_datos_05.png" width="210" alt="Permitir el Python del equipo"> | **Permitir el Python del equipo** | Autoriza scripts sin aislamiento. Pueden leer y borrar archivos: solo para código propio o revisado. |
| 6 | <img src="img/controles/ajustes_datos_06.png" width="197" alt="Guardar historial y eventos"> | **Guardar historial y eventos** | Registra señales y eventos en el equipo. |
| 7 | <img src="img/controles/ajustes_datos_07.png" width="167" alt="Días de historial"> | **Días de historial** | Tiempo que se conserva el historial antes de borrarse. |
| 8 | <img src="img/controles/ajustes_datos_08.png" width="158" alt="Descargar mis datos"> | **Descargar mis datos** | Entrega una copia de todo lo guardado. |
| 9 | <img src="img/controles/ajustes_datos_09.png" width="155" alt="Eliminar mis datos"> | **Eliminar mis datos** | Borra historial, perfil y registros después de confirmar. |
| 10 | <img src="img/controles/ajustes_datos_10.png" width="174" alt="Buscar actualizaciones"> | **Buscar actualizaciones** | Consulta la última versión publicada. Solo se conecta al pulsarlo. |
| 11 | <img src="img/controles/ajustes_datos_11.png" width="153" alt="Condiciones de uso"> | **Condiciones de uso** | Muestra la licencia académica, la autoría y las advertencias de seguridad. |


## 14. Problemas frecuentes

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| No deja exportar | Hay errores en rojo en el diagnóstico | Haga clic en el mensaje: lleva a la línea del programa |
| "La grata no alcanza este cordón" | La pieza está muy cerca de Y = 0 | Mueva el origen de pieza hacia Y positivo o desactive la rutina de limpieza |
| "Se deposita fuera del sustrato" | La placa tiene un tamaño fijo menor que la pieza | Active «Ajustar a la pieza» |
| Aviso de voladizo | La pared se inclina más que el límite | Reoriente la pieza o use la muñeca |
| "Movimiento rechazado" | El destino sale de los recorridos | Revise los valores y el origen de pieza |
| La conexión no se establece | Dirección, puerto o cortafuegos | Use «Probar» en cada enlace y revise que ambos equipos estén en la misma red |
| La vista 3D va lenta | Equipo sin aceleración gráfica | Actualice el controlador de video; la simulación no pierde precisión |

## 15. Seguridad, autoría y contacto

DT-WAAM no es un sistema de seguridad. El arco eléctrico causa quemaduras, daño ocular, incendio, choque eléctrico y humos tóxicos. Pruebe todo programa nuevo en vacío, con el arco deshabilitado y con personal calificado. Lea los [términos de uso](../TERMINOS.md).

El gemelo digital es autoría de Jorge Nicolás Garzón Acevedo. El modelado de la máquina hace parte de la autoría del equipo PAI. Quien quiera replicar el mecanismo o basarse en él debe escribir antes y citar la obra:

| Persona | Correo |
|---|---|
| Jorge Nicolás Garzón Acevedo, autor | jngarzona@unal.edu.co |
| Prof. Juan Hernando Reyes Pacheco, Grupo ARGES | jhreyesp@unal.edu.co |
| David Felipe Ruiz Reyes, monitor académico y líder del Grupo ARGES | daruizre@unal.edu.co |

Los créditos completos están en [CREDITOS.md](../CREDITOS.md).
