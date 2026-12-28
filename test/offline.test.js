const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const worker = read('sw.js');
const cached = [...worker.match(/STATIC_ASSETS = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);

test('every file the pages load is cached for offline use', () => {
    ['index.html', 'classic.html'].forEach(page => {
        const loaded = [...read(page).matchAll(/<(?:script|link|img|a)\b[^>]*?(?:src|href)="([^"#:]+)"/g)].map(m => m[1]);
        assert.ok(loaded.length > 5);
        loaded.forEach(file => assert.ok(cached.includes(file), `${page} loads ${file}`));
    });
});

test('a first visit to either page installs offline support', () => {
    ['index.html', 'classic.html'].forEach(page => assert.match(read(page), /<script src="js\/pwa-manager\.js">/, page));
});

test('every file the stylesheets load is cached for offline use', () => {
    ['css/maze.css', 'css/organic.css'].forEach(sheet => {
        const loaded = [...read(sheet).matchAll(/url\(["']?(?!data:|#)([^"')]+)/g)].map(m => path.posix.join('css', m[1]));
        loaded.forEach(file => assert.ok(cached.includes(file), `${sheet} loads ${file}`));
    });
});

test('every cached file exists, since one missing file stops the install', () => {
    cached.forEach(file => assert.ok(fs.existsSync(path.join(ROOT, file)), file));
});

test('the app can be served from a subfolder', () => {
    const sources = ['index.html', 'classic.html', 'manifest.json', 'browserconfig.xml', 'sw.js', 'js/pwa-manager.js'];
    sources.forEach(file => assert.doesNotMatch(read(file), /["']\/(?!\/)[\w.]*["'/]/, file));
});

test('every app icon in the manifest is cached for offline use', () => {
    const icons = JSON.parse(read('manifest.json')).icons.map(icon => icon.src);
    assert.ok(icons.length > 0);
    icons.forEach(file => assert.ok(cached.includes(file), file));
});
