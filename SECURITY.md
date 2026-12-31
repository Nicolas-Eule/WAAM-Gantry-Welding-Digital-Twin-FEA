# Seguridad

## Informar una vulnerabilidad

Use el [aviso privado de GitHub](https://github.com/USUARIO/dt-waam/security/advisories/new). No abra un tema público. Incluya la versión, los pasos y el efecto.

Procuramos responder en 7 días y corregir lo grave en 30. Es un grupo universitario sin servicio de guardia. Publicaremos el aviso y su crédito cuando haya corrección.

Se corrige la última versión publicada.

## Verificar una descarga

Descargue solo desde [Releases](https://github.com/USUARIO/dt-waam/releases) y compare la huella con `SHA256SUMS.txt`:

```
certutil -hashfile DT-WAAM-0.9.0-win-x64.exe SHA256      (Windows)
shasum -a 256 DT-WAAM-0.9.0-mac-arm64.dmg                (macOS)
sha256sum DT-WAAM-0.9.0-linux-x86_64.AppImage            (Linux)
```

Con GitHub CLI puede comprobar además que se compiló aquí: `gh attestation verify <archivo> --repo USUARIO/dt-waam`.

**Los instaladores todavía no tienen firma de código.** Windows y macOS mostrarán un aviso de editor desconocido.

## Qué protege y qué no

El detalle está en [docs/SEGURIDAD.md](docs/SEGURIDAD.md).
