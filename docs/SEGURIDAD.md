# Modelo de seguridad

## Fronteras

| Entrada no confiable | Defensa | Prueba |
|---|---|---|
| Archivos 3D | Tamaño y triángulos máximos, XML sin DOCTYPE ni entidades, tope de descompresión, índices comprobados, hilo aparte con memoria y tiempo limitados | `prueba-geometria.js` |
| Páginas web abiertas en el mismo equipo | Clave de sesión aleatoria en una cookie `HttpOnly` y `SameSite=Strict`, comprobación de `Host` y `Origin` | `prueba-seguridad.js` |
| Scripts de Python | Intérprete en el navegador con una política que solo le deja leer su propia carpeta. El Python del equipo está deshabilitado de fábrica | `prueba-interfaz.js` |
| Otros equipos de la red | Servidor cerrado a la red de fábrica. Si se abre, los demás solo observan; para mandar hace falta un token de 16 caracteres o más | `prueba-seguridad.js` |
| Catálogo de la galería | Dirección fija, campos validados y huella SHA-256 por archivo | `prueba-seguridad.js` |
| Paquetes y proyectos ajenos | Firma Ed25519 y huella; proyectos con scrypt y AES-256-GCM | `prueba-seguridad.js` |
| Contenido de la ventana | CSP sin `unsafe-eval`, aislamiento de procesos de Electron, navegación y peticiones externas bloqueadas, fusibles del ejecutable | Autoprueba del paquete |

## Límites para la máquina

- Los comandos se validan contra los recorridos y la velocidad de cada eje.
- Voltaje, alambre y avance tienen límites duros configurables.
- Con una máquina real, el inicio exige un programa sin errores y una lista de verificación confirmada para ese programa exacto (por su huella).
- El paro se transmite siempre que haya enlace.

- La muñeca y la grata no se pueden mover ni iniciar en una máquina real desde la aplicación. Falta validar los ejes B, C, U y V, la salida del motor y la medición de temperatura en el controlador.

## Lo que no protege

- MQTT, Modbus, rosbridge y el monitoreo remoto viajan **sin cifrar**. OPC UA se conecta sin seguridad de canal. Use una red aislada para la máquina.
- Quien tiene acceso a su sesión del sistema operativo tiene acceso a la aplicación.
- La firma de un paquete prueba que no se alteró desde que se exportó. No identifica a la persona: confirme la huella con ella.
- La revisión de choques usa cilindros y un mapa de alturas. No conoce mangueras, cables ni sujetadores que no se declaren como zonas.
