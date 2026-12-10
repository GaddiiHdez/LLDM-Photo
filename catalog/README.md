# Catálogo Remoto de Recursos — BereaSnap

Esta carpeta permite agregar, actualizar o quitar marcos y logotipos PNG para todos los usuarios de BereaSnap **sin tener que compilar ni instalar un APK nuevo**.

## Dos formas de actualizar el catálogo

1. **Desde BereaSnap (Panel Administrador integrado)**:
   - Abre el menú `⋮` → **Administrar catálogo remoto** (o entra a la versión web con `?admin=1`).
   - Pega tu **GitHub Personal Access Token** (permiso `Contents: Read & Write` sobre este repositorio).
   - Sube tus PNG, elige si tienen texto dinámico o emblema inferior central y presiona **Publicar**.

2. **Directo en GitHub Web / GitHub Desktop**:
   - Sube o borra tus archivos `.png` / `.webp` dentro de `catalog/frames/` o `catalog/logos/`.
   - El workflow automático **Sincronizar Catálogo Remoto** regenerará `catalog/catalog.json` en unos segundos sin disparar compilación de APK.

Una vez publicado, las apps descargan las novedades silenciosamente al abrir (o al tocar **Sincronizar** en Marcos/Logo) y las guardan en IndexedDB para trabajar **100% offline**.
