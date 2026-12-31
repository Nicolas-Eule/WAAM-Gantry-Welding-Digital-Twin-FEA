# Publicar el repositorio

1. En GitHub, cree un repositorio vacío llamado `dt-waam`, sin README ni licencia.
2. En `app/`, escriba su usuario en todos los enlaces: `npm run repositorio -- su-usuario`.
3. En la carpeta principal:

```
git init -b main
git add .
git commit -m "DT-WAAM 0.9.0"
git remote add origin https://github.com/su-usuario/dt-waam.git
git push -u origin main
```

4. En **Settings / Security**, active los avisos privados de vulnerabilidades.

# Publicar una versión

1. Cambie `version` en `app/package.json` y agregue la entrada en `CHANGELOG.md` y `CITATION.cff`.
2. En `app/`: `npm install --package-lock-only`, `npm run avisos`, `npm test`, `npm run test:interfaz`.
3. Suba los cambios y luego la etiqueta: `git tag v0.9.0 && git push origin v0.9.0`.
4. GitHub Actions compila Windows, macOS y Linux, prueba cada paquete y deja un **borrador** con huellas y lista de componentes.
5. Descargue el instalador de Windows, instálelo en un equipo limpio y pruébelo.
6. Publique el borrador. La página de aplicaciones del grupo apunta siempre a la última versión.

## Aprobar una pieza de la galería

1. Descargue el zip del tema y ábralo en DT-WAAM.
2. Compruebe que no copie un diseño ajeno, que no sea un arma o componente controlado y que no contenga datos personales.
3. Copie el STL a `pages/aplicaciones/galeria/` del sitio y agregue su `ficha.json` a `catalogo.json`.
4. Para retirarla, borre ambos y responda el tema.
