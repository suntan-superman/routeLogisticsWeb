const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { getConfig } = require('@expo/config');
const plist = require('@expo/plist').default;
const { expo: source } = require('../app.json');
const { assertEqual, nativeVersions, checkNativeProject } = require('./checkLocalBuild');

test('effective native build versions come from the checked-in app.json', () => {
  const effective = getConfig(path.resolve(__dirname, '..')).exp;
  assert.equal(effective.version, source.version);
  assert.equal(effective.ios.buildNumber, source.ios.buildNumber);
  assert.equal(effective.android.versionCode, source.android.versionCode);
  assert.equal(effective.ios.bundleIdentifier, 'com.worksidesoftware.routelogisticsapp');
});

test('local Xcode version verification detects a stale native project', () => {
  const values = nativeVersions({ CFBundleShortVersionString: '1.0.4', CFBundleVersion: '7' });
  assert.deepEqual(values, { version: '1.0.4', build: '7' });
  assert.throws(() => assertEqual('Native iOS build', '6', '7'), /Run npm run ios:prepare/);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-local-ios-version-'));
  try {
    fs.mkdirSync(path.join(temp, 'RouteLogistics.xcodeproj'));
    fs.mkdirSync(path.join(temp, 'RouteLogistics'));
    fs.writeFileSync(path.join(temp, 'RouteLogistics', 'Info.plist'), plist.build({ CFBundleShortVersionString: '1.0.4', CFBundleVersion: '6' }));
    assert.throws(() => checkNativeProject(temp, '1.0.4', '7'), /Native iOS build is 6/);
    fs.writeFileSync(path.join(temp, 'RouteLogistics', 'Info.plist'), plist.build({ CFBundleShortVersionString: '1.0.4', CFBundleVersion: '7' }));
    assert.doesNotThrow(() => checkNativeProject(temp, '1.0.4', '7'));
  } finally {
    if (path.dirname(temp) === os.tmpdir()) fs.rmSync(temp, { recursive: true, force: true });
  }
});
