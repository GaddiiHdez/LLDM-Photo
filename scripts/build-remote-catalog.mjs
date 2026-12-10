import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CATALOG_DIR = path.join(ROOT_DIR, 'catalog');
const FRAMES_DIR = path.join(CATALOG_DIR, 'frames');
const LOGOS_DIR = path.join(CATALOG_DIR, 'logos');
const CATALOG_PATH = path.join(CATALOG_DIR, 'catalog.json');

const IMAGE_EXT_REGEX = /\.(png|webp|svg)$/i;

function humanizeFilename(filename) {
  const base = filename.replace(/\.[^.]+$/, '');
  return base
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function slugifyId(prefix, filename) {
  const stem = filename
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${prefix}-${stem || 'asset'}`;
}

function fileShaShort(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
}

function inferHasBottomEmblem(filename) {
  const lower = filename.toLowerCase();
  return (
    lower.includes('centenario') ||
    lower.includes('aniversario') ||
    lower.includes('notexto') ||
    lower.includes('oracion7pm') ||
    lower.includes('escuela-dominical')
  );
}

function scanAssets(dir, prefix, previousItems = []) {
  if (!fs.existsSync(dir)) return [];
  const files = fs
    .readdirSync(dir)
    .filter((name) => IMAGE_EXT_REGEX.test(name))
    .sort((a, b) => a.localeCompare(b));

  const prevByPath = new Map(previousItems.map((item) => [item.file, item]));

  return files.map((file) => {
    const absPath = path.join(dir, file);
    const prev = prevByPath.get(file);
    const version = fileShaShort(absPath);

    return {
      id: prev?.id || slugifyId(prefix, file),
      name: prev?.name || humanizeFilename(file),
      file,
      version,
      ...(prefix === 'remote-frame'
        ? {
            isDynamic: prev?.isDynamic ?? false,
            hasBottomEmblem: prev?.hasBottomEmblem ?? inferHasBottomEmblem(file),
            ...(prev?.defaultEventTitle ? { defaultEventTitle: prev.defaultEventTitle } : {}),
          }
        : {}),
    };
  });
}

function main() {
  let existing = { catalogVersion: 1, updatedAt: '', frames: [], logos: [] };
  if (fs.existsSync(CATALOG_PATH)) {
    try {
      existing = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
    } catch {
      // Ignorar JSON corrupto y reconstruir desde archivos
    }
  }

  const nextFrames = scanAssets(FRAMES_DIR, 'remote-frame', existing.frames || []);
  const nextLogos = scanAssets(LOGOS_DIR, 'remote-logo', existing.logos || []);

  const prevSerialized = JSON.stringify({ frames: existing.frames || [], logos: existing.logos || [] });
  const nextSerialized = JSON.stringify({ frames: nextFrames, logos: nextLogos });

  if (prevSerialized === nextSerialized && existing.catalogVersion) {
    console.log('[Catalog] Sin cambios en catalog/frames ni catalog/logos.');
    return;
  }

  const nextCatalog = {
    catalogVersion: Number(existing.catalogVersion || 0) + 1,
    updatedAt: new Date().toISOString(),
    frames: nextFrames,
    logos: nextLogos,
  };

  fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(nextCatalog, null, 2)}\n`, 'utf8');
  console.log(
    `[Catalog] catalog.json actualizado (v${nextCatalog.catalogVersion}): ${nextFrames.length} marcos, ${nextLogos.length} logos.`
  );
}

main();
