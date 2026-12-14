# REFRICLIMATIC ERP — Demo

Demo frontend de gestión de alquileres, flota, facturación y cobranzas. Los nombres de empresas se usan como referencias de la demo; los contactos y las operaciones son ficticios; el corte de demostración es el 09/12/2026. Los datos y archivos se guardan en el navegador. No es un sistema productivo ni emite documentos tributarios.

## Ejecutar

Requisitos: Node.js 24 y pnpm 11.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Abrir la dirección local indicada por Vite. Para comprobar el proyecto:

```sh
pnpm build
pnpm lint
pnpm typecheck
pnpm test
```

La suite opcional de navegador se ejecuta con `pnpm test:e2e` y utiliza Microsoft Edge por defecto. Para publicar `dist`, el servidor debe redirigir las rutas a `index.html`.

Los importes se almacenan en centavos enteros y conservan su moneda; las operaciones y documentos están vinculados. Los PDF originales adjuntados permanecen en IndexedDB del navegador.
