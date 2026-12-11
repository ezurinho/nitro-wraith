#!/usr/bin/env node
'use strict';

/*
 * Regresion visual del panel.
 *
 * Las capturas las produce el banco de pruebas con el estado sembrado: los seis
 * temas de Live y Tune/Log/garaje en espera, en carrera y detenido. Este CLI
 * las compara contra las baselines guardadas en `tests/visual/baselines/` y
 * falla cuando mas de un umbral de pixeles cambia. No hay dependencias: PNG se
 * decodifica con `zlib`, que viene con Node.
 *
 *   npm run visual         # captura + compara
 *   npm run visual:accept  # captura + guarda las baselines nuevas
 *
 * El umbral vive en tests/visual/config.json. La tolerancia por canal perdona
 * el antialiasing; el ratio de pixeles distintos detecta un layout movido, una
 * fila nueva o un tema roto. Cada captura lleva una huella del navegador: una
 * baseline de otra plataforma se avisa en el informe (las fuentes no son las
 * mismas), y se regenera con `visual:accept` en esa maquina.
 */

const fs = require('fs');
const path = require('path');

const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_FILE = path.join(ROOT, 'tests', 'visual', 'config.json');
const CURRENT_DIR = path.join(ROOT, 'tests', 'visual', 'current');
const BASELINE_DIR = path.join(ROOT, 'tests', 'visual', 'baselines');
const REPORT_FILE = path.join(CURRENT_DIR, 'report.json');
const MANIFEST_FILE = path.join(BASELINE_DIR, 'manifest.json');

function fail(message) {
  console.error(`visual: ${message}`);
  process.exit(1);
}

// `--only <texto>` limita la orden a las capturas cuyo id, archivo o etiqueta
// contenga ese texto. Sin el, `accept` sobrescribe todas las baselines de una
// vez y un cambio de layout arrastra consigo las regresiones que vinieron con
// el: aceptar `log` no tiene por que aceptar `garage`.
function onlyFilter() {
  const at = process.argv.indexOf('--only');
  if (at < 0) return '';
  const value = String(process.argv[at + 1] || '').trim().toLowerCase();
  if (!value) fail('--only needs a value, for example --only log');
  return value;
}

function selectShots(shots) {
  const only = onlyFilter();
  if (!only) return shots;
  const matched = shots.filter((shot) => `${shot.id} ${shot.file} ${shot.label}`.toLowerCase().includes(only));
  if (!matched.length) fail(`--only ${only} matches no shot`);
  return matched;
}

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function config() {
  const value = readJson(CONFIG_FILE);
  if (!value) fail(`missing ${path.relative(ROOT, CONFIG_FILE)}`);
  const themes = Array.isArray(value.themes) ? value.themes.filter(Boolean) : [];
  if (!themes.length) fail('config.themes is empty');
  return {
    themes,
    maxDiffRatio: Number(value.maxDiffRatio) > 0 ? Number(value.maxDiffRatio) : 0.0025,
    channelTolerance: Number.isFinite(Number(value.channelTolerance))
      ? Math.max(0, Math.min(255, Number(value.channelTolerance)))
      : 12,
    viewport: value.viewport || null,
    // Segundo ancho para la misma matriz: el panel recorta su ancho a
    // `100vw - 32px`, asi que solo un viewport estrecho ejercita el ajuste.
    narrow: value.narrow && Number(value.narrow.width) > 0 ? value.narrow : null,
    views: Array.isArray(value.views)
      ? value.views.filter((view) => typeof view === 'string' && view.trim())
      : [],
    states: Array.isArray(value.states)
      ? value.states.filter((state) => typeof state === 'string' && state.trim())
      : [],
  };
}

// Una captura por tema de Live y una por vista/estado fuera de Live. El nombre
// del archivo es la identidad de la baseline: `theme-carbon.png`,
// `view-tune-idle.png` o, en el ancho estrecho, `narrow-view-tune-idle.png`.
function shotList(cfg) {
  const shots = cfg.themes.map((theme) => ({
    id: `theme-${theme}`,
    file: `theme-${theme}.png`,
    label: theme,
    theme,
  }));
  for (const view of cfg.views) {
    for (const state of cfg.states) {
      const id = `view-${view}-${state}`;
      shots.push({ id, file: `${id}.png`, label: `${view} · ${state}`, view, state });
    }
  }
  if (cfg.narrow) {
    for (const view of cfg.views) {
      for (const state of cfg.states) {
        const id = `narrow-view-${view}-${state}`;
        shots.push({
          id,
          file: `${id}.png`,
          label: `${view} · ${state} · narrow`,
          view,
          state,
          variant: 'narrow',
        });
      }
    }
  }
  return shots;
}

const { comparePair, decodePng, encodePng, failureMessage } = require('./visual-compare');

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/* --------------------------------------------------------------------------
 * Comparacion
 * ------------------------------------------------------------------------ */

function capture() {
  fs.rmSync(CURRENT_DIR, { recursive: true, force: true });
  fs.mkdirSync(CURRENT_DIR, { recursive: true });
  const cfg = config();
  console.log('visual: capturing Live themes plus Tune, Log and the garage with the harness...');
  const result = spawnSync(process.execPath, [path.join(ROOT, 'tests', 'live', 'run.js')], {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      SHOT_DIR: CURRENT_DIR,
      VISUAL_CAPTURE: '1',
      // The capture opens its own page and seeds it. Running the 469 live
      // checks first added ten minutes and made the Windows job time out.
      VISUAL_ONLY: '1',
      // El ancho estrecho viaja como JSON: el harness y el config no pueden
      // separarse sin que se note.
      ...(cfg.narrow ? { VISUAL_NARROW: JSON.stringify(cfg.narrow) } : {}),
    },
  });
  if (result.error) fail(result.error.message);
  if (result.status !== 0) {
    process.exitCode = result.status || 1;
    return false;
  }
  return true;
}

function compare() {
  const cfg = config();
  const manifest = readJson(MANIFEST_FILE, {});
  const fingerprint = readJson(path.join(CURRENT_DIR, 'fingerprint.json'), {});
  const currentEngine = fingerprint.engine || null;
  const baselineEngine = manifest.engine || null;
  const engineMatches = Boolean(currentEngine && baselineEngine
    && currentEngine.product === baselineEngine.product
    && currentEngine.platform === baselineEngine.platform);

  if (currentEngine && baselineEngine && !engineMatches) {
    console.warn('visual: baseline was captured with a different browser/platform:');
    console.warn(`  baseline: ${baselineEngine.product || '?'} · ${baselineEngine.platform || '?'}`);
    console.warn(`  current:  ${currentEngine.product || '?'} · ${currentEngine.platform || '?'}`);
    console.warn('  fonts differ across platforms; regenerate with `npm run visual:accept` if the diff is text-only.');
  }

  const results = [];
  let failed = 0;
  const shots = selectShots(shotList(cfg));

  for (const shot of shots) {
    const baselineFile = path.join(BASELINE_DIR, shot.file);
    const currentFile = path.join(CURRENT_DIR, shot.file);
    const row = {
      shot: shot.id,
      label: shot.label,
      theme: shot.theme || null,
      view: shot.view || null,
      state: shot.state || null,
      name: shot.file,
      ok: false,
    };

    if (!fs.existsSync(baselineFile)) {
      row.error = 'missing baseline';
    } else if (!fs.existsSync(currentFile)) {
      row.error = 'missing capture';
    } else {
      try {
        const compared = comparePair(baselineFile, currentFile, cfg);
        Object.assign(row, {
          ok: compared.ok,
          reason: compared.reason,
          pixels: compared.pixels,
          changed: compared.changed,
          ratio: compared.ratio,
          bbox: compared.bbox,
          width: compared.width,
          height: compared.height,
          // A size mismatch has no pixel count: the row carries the two sizes
          // so the line says them instead of "null px".
          baselineSize: compared.baseline || null,
          currentSize: compared.current || null,
        });
        // La version y el objetivo de ritmo se ven en la foto y cambian solos:
        // una release sube el numero de version, y el objetivo. Cuando la
        // baseline se acepto con otros valores, el aviso lo dice en la misma
        // linea del fallo en vez de dejarlo a que alguien recorte el PNG.
        if (!row.ok) {
          const was = (manifest.images && manifest.images[shot.file] && manifest.images[shot.file].state) || null;
          const now = fingerprint.state || null;
          if (was && now) {
            const moved = [];
            if (was.version && now.version && was.version !== now.version) {
              moved.push(`version ${was.version} -> ${now.version}`);
            }
            if (was.target && now.target && was.target !== now.target) {
              moved.push(`target ${was.target} -> ${now.target}`);
            }
            if (moved.length) row.stateNote = moved.join(' · ');
          }
        }
        if (compared.overlay) {
          const diffFile = path.join(CURRENT_DIR, `diff-${shot.id}.png`);
          fs.writeFileSync(diffFile, encodePng(compared.width, compared.height, compared.overlay));
          row.diff = path.relative(ROOT, diffFile);
        }
      } catch (error) {
        row.error = error.message;
      }
    }

    if (!row.ok) failed += 1;
    results.push(row);
  }

  const report = {
    at: new Date().toISOString(),
    config: cfg,
    engine: { baseline: baselineEngine, current: currentEngine, matches: engineMatches },
    results,
  };
  fs.mkdirSync(CURRENT_DIR, { recursive: true });
  fs.writeFileSync(REPORT_FILE, `${JSON.stringify(report, null, 2)}\n`);

  for (const row of results) {
    if (row.error) {
      console.log(`visual: ${row.label.padEnd(18)} FAIL  ${row.error}`);
      continue;
    }
    const state = row.ok ? 'ok  ' : 'FAIL';
    const note = row.stateNote ? `  [${row.stateNote}]` : '';
    if (row.reason === 'size' && row.baselineSize && row.currentSize) {
      const was = `${row.baselineSize.width}x${row.baselineSize.height}`;
      const now = `${row.currentSize.width}x${row.currentSize.height}`;
      console.log(`visual: ${row.label.padEnd(18)} ${state} size ${was} -> ${now}${note}`);
      continue;
    }
    const pct = `${(row.ratio * 100).toFixed(3)}%`;
    const extra = row.ok ? '' : `  bbox ${row.bbox ? `${row.bbox.width}x${row.bbox.height}@${row.bbox.x},${row.bbox.y}` : 'n/a'}`;
    console.log(`visual: ${row.label.padEnd(18)} ${state} ${pct.padStart(8)} of ${row.pixels} px (${row.changed} changed)${extra}${note}`);
  }
  console.log(`visual: threshold ${(cfg.maxDiffRatio * 100).toFixed(2)}% · channel tolerance ${cfg.channelTolerance}/255`);
  console.log(`visual: report ${path.relative(ROOT, REPORT_FILE)}`);
  if (shots.length !== shotList(cfg).length) {
    console.log(`visual: compared ${shots.length} of ${shotList(cfg).length} shots (--only)`);
  }

  if (failed) {
    console.error(failureMessage(failed, results.length, cfg, path.relative(ROOT, CURRENT_DIR)));
    process.exitCode = 1;
    return false;
  }
  console.log(`visual: ${results.length}/${results.length} shots within the threshold.`);
  return true;
}

function accept() {
  const cfg = config();
  const fingerprint = readJson(path.join(CURRENT_DIR, 'fingerprint.json'), {});
  const only = onlyFilter();
  const shots = selectShots(shotList(cfg));
  const images = {};
  const expected = new Set(shotList(cfg).map((shot) => shot.file));

  fs.mkdirSync(BASELINE_DIR, { recursive: true });
  // Una baseline retirada del config se borra para que nadie la confunda con
  // una captura viva; el resto del directorio no se toca. Con --only no se
  // poda nada: lo que no se acepto sigue siendo baseline valida.
  if (!only) {
    for (const file of fs.readdirSync(BASELINE_DIR)) {
      if (/^(theme|view|narrow-view)-.*\.png$/.test(file) && !expected.has(file)) {
        fs.rmSync(path.join(BASELINE_DIR, file), { force: true });
      }
    }
  }

  for (const shot of shots) {
    const from = path.join(CURRENT_DIR, shot.file);
    if (!fs.existsSync(from)) fail(`capture missing for ${shot.id}; run the capture first`);
    const buffer = fs.readFileSync(from);
    const decoded = decodePng(buffer);
    fs.writeFileSync(path.join(BASELINE_DIR, shot.file), buffer);
    images[shot.file] = {
      sha256: sha256(buffer),
      width: decoded.width,
      height: decoded.height,
      state: fingerprint.state || null,
    };
  }

  // Con --only el manifiesto se fusiona: las baselines que no se aceptaron
  // siguen siendo las mismas y no pueden desaparecer del indice.
  const previous = readJson(MANIFEST_FILE, {});
  const manifest = {
    version: 2,
    capturedAt: new Date().toISOString(),
    engine: fingerprint.engine || null,
    viewport: fingerprint.viewport || cfg.viewport,
    narrow: cfg.narrow,
    views: cfg.views,
    states: cfg.states,
    thresholds: {
      maxDiffRatio: cfg.maxDiffRatio,
      channelTolerance: cfg.channelTolerance,
    },
    images: only ? { ...(previous.images || {}), ...images } : images,
  };
  fs.writeFileSync(MANIFEST_FILE, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`visual: ${shots.length} baseline(s) saved in ${path.relative(ROOT, BASELINE_DIR)}${only ? ` (--only ${only})` : ''}`);
}

function main() {
  const command = process.argv[2] || 'run';
  if (command === 'capture') {
    capture();
    return;
  }
  if (command === 'compare') {
    compare();
    return;
  }
  if (command === 'accept') {
    // Aceptar sin capturas frescas seria guardar lo que hubiera en current.
    const first = selectShots(shotList(config()))[0];
    if (!first || !fs.existsSync(path.join(CURRENT_DIR, first.file))) {
      if (!capture()) return;
    }
    accept();
    return;
  }
  if (command === 'run') {
    if (capture()) compare();
    return;
  }
  console.error('usage: node tools/visual.js [run|capture|compare|accept] [--only <text>]');
  process.exit(2);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    fail(error.message || String(error));
  }
}
