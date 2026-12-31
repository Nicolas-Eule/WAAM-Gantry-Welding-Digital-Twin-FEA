# Cambios

## 0.9.0: primera versión pública

**Piezas.** Importa STL, 3MF, OBJ, AMF y STEP. Repara huecos, normales y caras defectuosas. Orienta para reducir voladizos, escala por porcentaje, medida o volumen disponible, y avisa de paredes más delgadas que el cordón.

**Fabricación.** Revisa choques de la pistola, zonas de exclusión y límites de voltaje, alambre y avance. Estima la temperatura al iniciar cada capa. Exporta un paquete con huella SHA-256, firma e informe, y se niega a exportar si hay errores.

**Máquina virtual.** Modelo 3D de la máquina del grupo, con husillos roscados que giran según su paso, soportes de motor y pilotos que muestran el estado. La simulación se reproduce en tiempo real y se acelera hasta ×100 sin detenerla.

**Efectores.** El carro lleva la pistola adelante y una grata con motor atrás, en su propia muñeca de dos ejes. La grata va guardada a 90° mientras se suelda. La rutina de limpieza reescribe cualquier programa para que, en cada espera, gire hacia el cordón y lo recorra cuando baja a la temperatura elegida (150 °C por defecto). La pistola se puede montar en el soporte fijo o en una muñeca de dos ejes (C gira ±90°, B inclina ±60°) para soldar filetes e inclinarse con la pared de la pieza.

**Sustrato.** Placa base de 3/8" que se ajusta a la pieza o se define a mano, con su espesor incluido en el origen, los choques y el informe.

**Proyectos y galería.** Archivos `.dtwaam` con cifrado opcional. Galería con búsqueda y vista 3D, y preparación de piezas para publicar.

**Seguridad y privacidad.** Acceso con clave de sesión, Python aislado, archivos leídos en un hilo separado, secretos cifrados y borrado de datos.

**Análisis.** Modelo termomecánico y metalúrgico en Julia y Gmsh de las ocho piezas de ejemplo, con y sin limpieza entre capas, y comparación de cinco alambres. Está en `julia/` y se resume en el README.

**Comparación.** La mecánica se contrastó con CalculiX. El alabeo y la tensión residual no convergen con un elemento por capa y se retiraron de los resultados. ANSYS queda sin resultados por las condiciones de su licencia.

**Página web.** Resumen interactivo de la investigación en `web/`.

**Manual.** Una imagen y una explicación por cada control, en `manual/`.

**Licencia.** Uso exclusivamente académico. El uso industrial requiere autorización del autor.

**Pendiente.** Validación en máquina real, firma de código y calibración del modelo térmico.
