# ANSYS

**Esta sección no contiene resultados.** No se ejecutó ningún cálculo con ANSYS para este trabajo.

## Por qué

Se revisó el acuerdo de licencia que muestra el instalador de Ansys Student (*Clickwrap Agreement for Licensed Offerings*, versión del 20 de octubre de 2026). Sin consentimiento escrito de Ansys, tres cláusulas impiden la comparación prevista:

| Cláusula | Qué limita | Efecto en este trabajo |
|---|---|---|
| 2(f) | Publicar o entregar comparaciones, validaciones o pruebas relacionadas con el programa | No se pueden incluir cifras de ANSYS en el repositorio, en el README ni en la página web |
| 2(g)(i) y 2(h) | Usar el programa o sus resultados para validar, comparar o reproducir otro software que cumpla sus funciones | El modelo en Julia puede considerarse una alternativa al programa |
| 2(g)(ii) | Operar el programa, o usar sus resultados, en conexión con un sistema de inteligencia artificial | No se puede automatizar la comparación con un asistente de IA |

Es una lectura técnica, no una asesoría jurídica. El mismo acuerdo indica que un contrato escrito previo con Ansys lo reemplaza. Por eso, un contrato de la Universidad podría permitir algo distinto: hay que consultarlo.

## Qué se hizo en su lugar

La comparación se hizo con [CalculiX](../comparacion/README.md), un programa de elementos finitos de código abierto con licencia GPL.

## Qué falta para hacerla con ANSYS

1. Preguntar a la Universidad Nacional si tiene un contrato académico o de investigación con Ansys, y qué permite publicar.
2. Pedir a Ansys el consentimiento escrito. Texto sugerido:

> Soy estudiante de la Maestría en Automatización Industrial de la Universidad Nacional de Colombia. Solicito autorización escrita, según las cláusulas 2(f), 2(g) y 2(h) del acuerdo de Ansys Student, para: (1) comparar la deformación y la tensión residual de un muro y un cilindro depositados por arco, calculadas en Mechanical APDL, con las de un modelo propio en Julia; y (2) publicar esa comparación en un repositorio académico, una página web y una ponencia. Agradezco indicar si puedo automatizar los cálculos con un asistente de inteligencia artificial y qué texto de atribución debo usar.

3. Con la autorización, guardar aquí el documento, los archivos de entrada y los resultados.

ANSYS es una marca registrada de ANSYS, Inc. Este proyecto no está afiliado ni respaldado por esa empresa.
