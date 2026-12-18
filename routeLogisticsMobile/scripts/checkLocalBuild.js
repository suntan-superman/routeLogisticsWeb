const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { getConfig } = require('@expo/config');
const plist = require('@expo/plist').default;

const project = path.resolve(__dirname, '..');
const source = require(path.join(project, 'app.json')).expo;

function assertEqual(label, actual, expected) {
  if (String(actual ?? '') !== String(expected ?? '')) {
    throw new Error(`${label} is ${actual ?? 'missing'}; expected ${expected ?? 'missing'}. Run npm run ios:prepare before building.`);
  }
}

function nativeVersions(infoPlist) {
  return { version: infoPlist.CFBundleShortVersionString, build: infoPlist.CFBundleVersion };
}

function checkNativeProject(iosDir, version, build) {
  if (!fs.existsSync(iosDir)) throw new Error('Native iOS project is missing. Run npm run ios:prepare first.');
  const projectName = fs.readdirSync(iosDir).find(name => name.endsWith('.xcodeproj'));
  if (!projectName) throw new Error('Xcode project is missing. Run npm run ios:prepare first.');
  const appDir = path.join(iosDir, projectName.slice(0, -'.xcodeproj'.length));
  const infoPath = path.join(appDir, 'Info.plist');
  if (!fs.existsSync(infoPath)) throw new Error('App Info.plist is missing. Check the generated iOS project before installing.');
  const found = nativeVersions(plist.parse(fs.readFileSync(infoPath, 'utf8')));
  assertEqual('Native iOS version', found.version, version);
  assertEqual('Native iOS build', found.build, build);
}

function main() {
  const effective = getConfig(project).exp;
  assertEqual('Expo version', effective.version, source.version);
  assertEqual('Expo iOS build', effective.ios?.buildNumber, source.ios?.buildNumber);
  assertEqual('Expo Android version code', effective.android?.versionCode, source.android?.versionCode);
  assertEqual('iOS bundle identifier', effective.ios?.bundleIdentifier, source.ios?.bundleIdentifier);
  assertEqual('Android package', effective.android?.package, source.android?.package);
  if (process.argv.includes('--native')) checkNativeProject(path.join(project, 'ios'), effective.version, effective.ios.buildNumber);
  let commit = 'unavailable';
  try {
    const repository = path.resolve(project, '..');
    commit = execFileSync('git', ['-c', `safe.directory=${repository.replace(/\\/g, '/')}`, '-C', repository, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { /* a source archive can still be checked */ }
  console.log(`Source ${commit} · ${effective.version} · iOS build ${effective.ios.buildNumber} · Android code ${effective.android.versionCode}${process.argv.includes('--native') ? ' · Xcode project verified' : ''}`);
}

if (require.main === module) main();
module.exports = { assertEqual, nativeVersions, checkNativeProject };
