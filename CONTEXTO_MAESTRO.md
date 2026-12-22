# CONTEXTO_MAESTRO.md — BereaSnap (LLDM Photo Studio)

> Documento maestro de contexto técnico y operativo para recuperación rápida tras formateo o inicio de nuevas sesiones de IA. Basado estrictamente en el estado verificado del repositorio.

---

## 1. Resumen Ejecutivo

- **Nombre de la app:** `BereaSnap` (`bereasnap` en `package.json`, `com.bereasnap.app` en `capacitor.config.json`).
- **Propósito y dominio:** Estudio fotográfico móvil/web orientado a equipos de comunicación de congregaciones de *La Luz del Mundo* (ejemplo local por defecto: *Vistas de la Cantera, Tepic*). Permite cargar fotos en lote (JPG/PNG/WebP/RAW), mejorarlas con ajustes y filtros, aplicar marcos institucionales con detección inteligente de orientación (H/V) y texto dinámico por EXIF, exportar/compartir por lote, sincronizar marcos/logos vía OTA desde GitHub y redactar notas de publicación para Facebook.
- **Versión actual:** `1.9.6` (`versionCode 37` en Android).
- **Rama activa y último commit:** `main` (sincronizada con `origin/main` y `codex/mejora-ux-bereasnap` en `ba290e3` — *polish(ui): auto-fit Centenario frame text, 2-line catalog titles and compact toasts (v1.9.6)*).
- **Tags recientes en Git:** `v1.9.3`, `v1.9.2`, `v1.9.1`, `v1.9.0`, `v1.8.2` (los releases `v1.9.4`–`v1.9.6` se generan automáticamente en GitHub Releases vía GitHub Actions al hacer push a `main`).
- **Repositorio remoto:** `https://github.com/GaddiiHdez/LLDM-Photo.git`

---

## 2. Stack Tecnológico y Arquitectura

- **Frontend:** React `19.2.8`, TypeScript `~6.0.2`, Vite `^8.2.0`, CSS puro (`src/index.css`), `lucide-react` `^1.30.0`, tipografías locales (`@fontsource/outfit`, `@fontsource/cinzel`, `@fontsource/jetbrains-mono`).
- **Empaquetado móvil:** Capacitor `^8.5.3` (`@capacitor/android`, `@capacitor/filesystem`, `@capacitor/share`, `@capacitor/status-bar`).
- **Procesamiento de imagen y archivos:** HTML5 Canvas + Web Worker (`src/workers/pixelProcessor.worker.ts`), decodificador RAW propio (`src/utils/rawDecoder.ts`), lector EXIF (`src/utils/exifParser.ts`), `jszip` + `file-saver`.
- **Persistencia local (sin backend/BD propia):**
  - `IndexedDB` (`src/utils/idbStorage.ts`, `sessionDraftStorage.ts`, `frameStorage.ts`, `logoStorage.ts`, `presetStorage.ts`): borradores de sesión, marcos/logos locales y caché offline del catálogo remoto.
  - `localStorage`: tema (`dark`/`light`), configuración de congregación/hashtags, ejemplos aprendidos de notas (`bereasnap_post_examples_v1`), API key opcional de DeepSeek y token PAT opcional de GitHub.
- **Calidad y pruebas:** Node.js `>=20.0.0` (`node --test` vía `scripts/run-tests.mjs`), `oxlint` `^1.75.0`.

```text
[Galería / Archivos / RAW]
        │
        ▼
  App.tsx (Estado de sesión, Undo/Redo, Lote)
   ├── PreviewStage.tsx + canvasEngine.ts + pixelProcessor.worker.ts
   ├── SidebarControls.tsx (Auto/Develop, Crop, Presets, FrameTab, Filmstrip)
   ├── PostNoteModal.tsx ──► postNoteService.ts (Offline + DeepSeek API + Memoria de estilo)
   └── CatalogAdminModal.tsx ──► remoteCatalogService.ts ──► GitHub (catalog/catalog.json)
        │
        ▼
  batchExporter.ts + mediaSaver.ts ──► Descarga Web / Capacitor Filesystem + Share
```

**Estructura principal de carpetas:**
- `src/components/`: UI principal (`Header.tsx`, `BatchDropzone.tsx`, `PreviewStage.tsx`, `SidebarControls.tsx`, `ExportModal.tsx`, `CatalogAdminModal.tsx`, `PostNoteModal.tsx`, `UpdateModal.tsx`, `sidebar/*`).
- `src/services/`: `remoteCatalogService.ts`, `postNoteService.ts`, `updateService.ts`, `shareReceiver.ts`.
- `src/utils/`: lógica pura de motor gráfico, EXIF, orientación de marcos (`frameOrientation.ts`), zonas seguras de texto (`frameLayout.ts`), historial (`editorHistory.ts`), redactor (`postNoteModel.ts`) y almacenamiento.
- `catalog/`: `catalog.json`, `frames/`, `logos/` (catálogo remoto OTA servido desde GitHub).
- `android/`: proyecto nativo Android generado/sincronizado con Capacitor.
- `tests/core.test.ts` y `scripts/run-tests.mjs`: suite de pruebas unitarias.

---

## 3. Producción / Despliegue

- **Distribución principal (Android APK):**
  - Workflow `.github/workflows/build-apk.yml` (*Construir BereaSnap APK Android*) en `ubuntu-latest` (Java 21 Temurin + Node 22 + Android SDK 36).
  - Se dispara en cada `push` a `main` (ignorando `catalog/**`, `docs/**`, `README.md`, `sync-catalog.yml`) o manualmente (`workflow_dispatch`).
  - Ejecuta `npm install`, `npm test`, `npm run build`, `npx cap sync android`, compila el APK y publica el Release en GitHub con `BereaSnap-v<version>.apk` y `BereaSnap.apk`.
- **Sincronización OTA de Catálogo:**
  - Workflow `.github/workflows/sync-catalog.yml` regenera `catalog/catalog.json` con `node scripts/build-remote-catalog.mjs` cuando cambian `catalog/frames/**` o `catalog/logos/**`.
- **Despliegue Web / Railpack / Nixpacks (opcional):**
  - `nixpacks.toml` configurado con `nodejs_20`, `npm install && npm run build`, y `npm start` (`npx serve dist -s -p ${PORT:-3000}`).
- **Variables de entorno / credenciales utilizadas (solo nombres, nunca valores):**
  - En CI (`.github/workflows/build-apk.yml`): `CAPACITOR_TELEMETRY` (`"false"`), `GITHUB_TOKEN` (automático de Actions para publicar releases).
  - En servidor web opcional (`package.json`): `PORT` (por defecto `3000`).
  - En el cliente (guardadas localmente en `localStorage` del dispositivo del usuario, **no** en `.env`): Token PAT de GitHub (scope `repo` o fine-grained `Contents: Read and write` en `GaddiiHdez/LLDM-Photo`) para administrar el catálogo remoto, y API Key opcional de DeepSeek (`deepseek-chat`).

---

## 4. Seguridad y Roles (RBAC)

- No existe base de datos de usuarios ni sistema RBAC en servidor.
- **Usuario estándar:** usa la app 100% local/offline; descarga actualizaciones de `catalog/` en modo lectura desde GitHub.
- **Administrador de catálogo (`?admin=1` o menú `⋮ → Administrar catálogo remoto`):** requiere ingresar manualmente un Personal Access Token de GitHub con permisos de escritura sobre el repositorio para subir, editar, reordenar o eliminar marcos/logos en `catalog/`.
- **Seguridad de credenciales:** las claves (GitHub PAT y DeepSeek API Key) viven únicamente en `localStorage` del dispositivo y nunca deben subirse al repositorio.

---

## 5. Estado Actual

Funcionalidades implementadas y verificadas al commit `ba290e3` (`v1.9.6`):
- **Edición y Lote:** carga múltiple (JPG/PNG/WebP/RAW), auto-mejora adaptativa (`rawProcessingEngine.ts`), curvas/luz/color/nitidez en Web Worker, encuadre inteligente, historial unificado Undo/Redo (`editorHistory.ts`) y auto-guardado de borrador en IndexedDB.
- **Marcos inteligentes H/V (`v1.9.3`):** separación automática de marcos horizontales y verticales en sesiones mixtas, auto-recorte proporcional al marco para evitar deformación y emparejado en 1 toque.
- **Texto dinámico sobre marco (`v1.9.6`):** clasificación automática de evento y fecha por EXIF, protección de emblema inferior central y auto-ajuste de fuente (`fitFontSizeToWidth`) para evitar colisiones en marcos como Centenario.
- **Catálogo remoto OTA (`v1.9.0`–`v1.9.4`):** galería móvil con vista *Transparencia / Sobre foto*, caché offline en IndexedDB, modal corregido con `createPortal` y tarjetas de 2 líneas.
- **Redactor de notas de publicación (`v1.9.5`–`v1.9.6`):** accesible desde menú `⋮ → Redactar nota`; genera notas offline con plantillas cálidas o vía DeepSeek usando ejemplos propios guardados localmente (*few-shot* / memoria de estilo).

---

## 6. Pendientes y Próximos Pasos

- **Para publicación en Google Play Store (si se decide abrir al público general):**
  1. Configurar firma de producción (`.aab` con `keystore` privado) en lugar de APK de desarrollo/CI.
  2. Hacer neutra la configuración inicial (que el usuario defina su congregación/hashtags la primera vez).
  3. Añadir enlace a Política de Privacidad.
  4. Probar exportación de lotes grandes (15–20 fotos) en dispositivos Android de gama media/baja (4–6 GB RAM).
- **Mejoras funcionales sugeridas (no implementadas aún):**
  - Constructor modular de marcos dentro de la app (marcos reutilizables adaptables a cualquier proporción).
  - Vista previa tipo mosaico de Facebook (3–4 fotos juntas) antes de exportar.
  - Exportar/Importar respaldo JSON de configuración y memoria de estilo.
  - Revisar `TAREAS_PENDIENTES.md` y `PLAN_MEJORA_UX_GEMINI.md` para histórico de ideas.

---

## 7. Archivos Locales / Sensibles NO versionados

Resultado real de `git status --ignored -s`:
- **No rastreado (`??`):**
  - `PLAN_MEJORA_UX_GEMINI.md` (documento local de notas/planificación UX; no subir a GitHub).
- **Ignorados por `.gitignore` (`!!`, regenerables automáticamente):**
  - `node_modules/`
  - `dist/`
  - `android/.gradle/`, `android/build/`, `android/app/build/`
  - `android/app/src/main/assets/public/`, `capacitor.config.json`, `capacitor.plugins.json`, `android/app/src/main/res/xml/config.xml`
- **Qué SÍ respaldar manualmente antes de formatear:**
  - `PLAN_MEJORA_UX_GEMINI.md` (si deseas conservar esas notas).
  - Tu **GitHub PAT** y tu **DeepSeek API Key** (si los tienes guardados solo en el navegador/app).
  - Archivos fuente externos de Photoshop (ej. en `D:\Photoshop\...` o Escritorio) si no están subidos al catálogo.
- **Qué NO hace falta respaldar:** `node_modules/`, `dist/`, `android/build/` ni APKs compilados (todo se regenera con `npm install`, `npm run build` y `npm run cap:sync`).

---

## 8. Restauración y Verificación Rápida

**Requisitos del entorno:** Node.js `>=20` (CI usa Node 22), Java 21 (Temurin) y Android SDK 36 (solo si compilarás APK local).

**Particularidades en Windows (PowerShell 5.1):**
- Usar `npm.cmd` y `npx.cmd` en lugar de `npm`/`npx` si hay restricciones de ExecutionPolicy.
- En PowerShell 5.1 usar `;` (no `&&`) para encadenar comandos.

```powershell
# 1. Clonar e instalar
git clone https://github.com/GaddiiHdez/LLDM-Photo.git "LLDM Photo Studio"
cd "LLDM Photo Studio"
npm.cmd install

# 2. Verificar pruebas unitarias, linter y build web
npm.cmd test
npx.cmd oxlint
npm.cmd run build

# 3. Sincronizar con Android y (opcional) compilar APK debug local
npm.cmd run cap:sync
cd android
.\gradlew.bat assembleDebug
```

---

## 9. Reglas Esenciales para el Agente

- **Idioma:** responder siempre en **español** al usuario; textos de UI y mensajes de error también en español.
- **Versionado y commits:**
  - Al publicar una nueva versión de app, actualizar coherentemente `package.json`, `src/version.ts` (`APP_VERSION`), `android/app/build.gradle` (`versionCode` y `versionName`) y `CHANGELOG.md`.
  - Mantener `PLAN_MEJORA_UX_GEMINI.md` sin rastrear salvo que el usuario pida lo contrario.
  - Sincronizar la rama `codex/mejora-ux-bereasnap` con `main` cuando se realice un release.
- **Seguridad:** nunca incluir tokens, contraseñas ni API keys en el código, commits o documentación.
- **Verificación:** ejecutar siempre `npm.cmd test`, `npx.cmd oxlint` y `npm.cmd run build` tras cambios de código; para cambios visuales en UI/CSS, validar en navegador (Chrome headless o dispositivo) antes de aprobar un release.
