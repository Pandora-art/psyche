#!/usr/bin/env node
/**
 * Сборка «Психеи» для macOS (Apple Silicon) и Windows.
 *
 * Основано на рабочем рецепте из программы «Выкройка», которая запускается
 * на этой macOS. Ключевые моменты, без которых Electron не стартует:
 *   1. упаковка app.asar отдельным шагом;
 *   2. удаление ElectronAsarIntegrity из Info.plist;
 *   3. подпись ad-hoc ПО КАЖДОМУ файлу (exe, app), а не через --deep;
 *   4. утилизация лишних .lproj;
 *   5. xattr -cr перед упаковкой в DMG.
 *
 *   node build.js [--mac] [--win] [--all]
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const asar = require('@electron/asar');

const ROOT = __dirname;
const APP_NAME = 'Психея';
const APP_ID = 'ru.psyche.app';
const VERSION = '1.0.0';
const RELEASE = path.join(ROOT, 'release');
const WORK = path.join(ROOT, '.build');
const KEEP_LOCALES = new Set(['ru', 'en', 'en_GB', 'en-US', 'ru-RU']);

function sh(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, { stdio: opts.stdio || 'pipe', cwd: opts.cwd || ROOT, encoding: 'utf8' });
  } catch (e) {
    if (!opts.ignore) throw e;
    return '';
  }
}
const log = (m) => console.log('  ' + m);
const step = (m) => console.log('\n▸ ' + m);

function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }
function rm(p) { fs.rmSync(p, { recursive: true, force: true }); }

/** Готовит папку приложения: main.js + renderer + package.json */
function stageApp() {
  const appDir = path.join(WORK, 'app');
  rm(appDir);
  ensureDir(path.join(appDir, 'renderer'));
  fs.copyFileSync(path.join(ROOT, 'main.js'), path.join(appDir, 'main.js'));
  fs.copyFileSync(path.join(ROOT, 'renderer', 'index.html'), path.join(appDir, 'renderer', 'index.html'));
  fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify({
    name: 'psyche',
    version: VERSION,
    main: 'main.js',
    description: 'Кабинет психолога',
    productName: APP_NAME,
  }, null, 2));
  return appDir;
}

/** Распаковывает Electron нужной архитектуры */
function electronZip(platform, arch) {
  const cacheRoot = path.join(process.env.HOME || '', 'Library/Caches/electron');
  if (!fs.existsSync(cacheRoot)) throw new Error('Нет кэша Electron');
  const want = `electron-v`; // ищем файл с нужной платформой и архитектурой
  const found = [];
  for (const d of fs.readdirSync(cacheRoot)) {
    const p = path.join(cacheRoot, d);
    if (!fs.statSync(p).isDirectory()) continue;
    for (const f of fs.readdirSync(p)) {
      if (f.startsWith(want) && f.endsWith(`-${platform}-${arch}.zip`)) {
        found.push(path.join(p, f));
      }
    }
  }
  if (!found.length) throw new Error(`Не найден Electron для ${platform}-${arch}`);
  found.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return found[0];
}

function unpackElectron(arch, dest) {
  rm(dest);
  ensureDir(dest);
  const zip = electronZip("darwin", arch);
  log('распаковка ' + path.basename(zip));
  sh('unzip', ['-q', '-o', zip, '-d', dest]);
  const src = path.join(dest, 'Electron.app');
  if (!fs.existsSync(src)) throw new Error('В архиве нет Electron.app');
  const appDir = path.join(dest, `${APP_NAME}.app`);
  fs.renameSync(src, appDir);
  return appDir;
}

function editPlist(plistPath, values, removeKeys = []) {
  const xml = fs.readFileSync(plistPath, 'utf8');
  let out = xml;
  for (const [k, v] of Object.entries(values)) {
    const re = new RegExp(`<key>${k}</key>\\s*<string>[^<]*</string>`);
    if (re.test(out)) out = out.replace(re, `<key>${k}</key>\n\t<string>${v}</string>`);
  }
  // удаляем нежелательные ключи вместе со значением
  for (const key of removeKeys) {
    const block = new RegExp(`<key>${key}</key>\\s*<dict>[\\s\\S]*?</dict>\\s*`, 'g');
    out = out.replace(block, '');
    const simple = new RegExp(`<key>${key}</key>\\s*<string>[^<]*</string>\\s*`, 'g');
    out = out.replace(simple, '');
  }
  fs.writeFileSync(plistPath, out);
}

function slimLocales(contents) {
  const res = path.join(contents, 'Resources');
  for (const f of fs.readdirSync(res)) {
    if (f.endsWith('.lproj') && !KEEP_LOCALES.has(f.replace('.lproj', ''))) {
      rm(path.join(res, f));
    }
  }
}

function buildMac(arch = 'arm64') {
  step(`macOS ${arch}`);
  ensureDir(RELEASE);
  const appDir = unpackElectron(arch, path.join(WORK, `mac-${arch}`));
  const contents = path.join(appDir, 'Contents');

  // 1. исполняемый файл
  const macosDir = path.join(contents, 'MacOS');
  const oldExe = path.join(macosDir, 'Electron');
  const newExe = path.join(macosDir, APP_NAME);
  if (fs.existsSync(oldExe)) fs.renameSync(oldExe, newExe);

  // 2. Info.plist
  editPlist(path.join(contents, 'Info.plist'), {
    CFBundleName: APP_NAME,
    CFBundleDisplayName: APP_NAME,
    CFBundleExecutable: APP_NAME,
    CFBundleIdentifier: APP_ID,
    CFBundleShortVersionString: VERSION,
    CFBundleVersion: VERSION,
    CFBundleIconFile: 'icon.icns',
    LSApplicationCategoryType: 'public.app-category.medical',
    NSHighResolutionCapable: 'true',
  }, ['ElectronAsarIntegrity', 'CFBundleIconName']);
  log('Info.plist обновлён, ElectronAsarIntegrity убран');

  // 3. иконка
  const res = path.join(contents, 'Resources');
  const icon = path.join(ROOT, 'build', 'icon.icns');
  if (fs.existsSync(icon)) {
    fs.copyFileSync(icon, path.join(res, 'icon.icns'));
    rm(path.join(res, 'electron.icns'));
    log('иконка установлена');
  }

  // 4. наше приложение в app.asar
  const appDirSrc = stageApp();
  const appAsar = path.join(res, 'app.asar');
  asar.createPackage(appDirSrc, appAsar).then(() => {}).catch(() => {});
  // синхронная упаковка через CLI
  rm(appAsar);
  const asarCli = path.join(ROOT, 'node_modules/@electron/asar/bin/asar.js');
  sh(process.execPath, [asarCli, 'pack', appDirSrc, appAsar]);
  log('app.asar собран');

  slimLocales(contents);

  // 5. подпись ad-hoc по каждому файлу (не --deep!)
  step('подпись ad-hoc');
  for (const target of [newExe, appDir]) {
    try {
      sh('codesign', ['--force', '--sign', '-', target]);
      log('подписано: ' + path.basename(target));
    } catch (e) {
      log('подпись не удалась: ' + path.basename(target));
    }
  }
  sh('codesign', ['--verify', '--deep', '--strict', appDir], { ignore: true });

  // 6. снимаем карантин
  sh('xattr', ['-cr', appDir], { ignore: true });
  log('карантин снят');

  // 7. DMG
  const stage = path.join(WORK, `dmg-${arch}`);
  rm(stage);
  ensureDir(stage);
  sh('cp', ['-R', appDir, path.join(stage, `${APP_NAME}.app`)]);
  try { fs.symlinkSync('/Applications', path.join(stage, 'Программы')); } catch (e) {}
  const dmgName = arch === 'arm64' ? `${APP_NAME}-macOS-AppleSilicon.dmg` : `${APP_NAME}-macOS-Intel.dmg`;
  const dmgPath = path.join(RELEASE, dmgName);
  rm(dmgPath);
  sh('hdiutil', ['create', '-volname', `${APP_NAME} ${VERSION}`, '-srcfolder', stage,
                 '-ov', '-format', 'UDZO', '-quiet', dmgPath]);
  log('DMG: ' + dmgName + ' (' + (fs.statSync(dmgPath).size / 1048576).toFixed(0) + ' МБ)');

  // 8. .app в release для локального запуска
  const appOut = path.join(RELEASE, arch === 'arm64' ? `${APP_NAME}.app` : `${APP_NAME}-Intel.app`);
  rm(appOut);
  sh('cp', ['-R', appDir, appOut]);
  log('приложение: ' + path.basename(appOut));
  return { appOut, dmgPath };
}

function main() {
  const args = process.argv.slice(2);
  const all = args.includes('--all') || args.length === 0;
  ensureDir(WORK);
  if (all || args.includes('--mac')) buildMac('arm64');
  console.log('\nготово');
}

main();
