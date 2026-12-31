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

Esta sección explica los {{N}} controles de la aplicación. Cada número de la captura corresponde a una fila de la tabla.

{{CONTROLES}}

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
