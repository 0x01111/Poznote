'use strict';

// js/mobile-note-link.js: a note tapped on another page of the app is shown on
// a phone. The slide was lost once for every page at the same time (6.156.1),
// then given back one page at a time: these cases hold it for all of them.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = path.join(__dirname, '../../src');
const PAGE = 'https://notes.example/app/dashboard.php?workspace=Work';

function load({ width = 390, appPage = false } = {}) {
    let onClick = null;
    const window = { innerWidth: width, location: new URL(PAGE) };
    const document = {
        addEventListener: (type, handler) => { if (type === 'click') onClick = handler; },
        getElementById: id => (appPage && id === 'right_col' ? {} : null),
    };
    vm.runInNewContext(fs.readFileSync(path.join(SRC, 'public/js/mobile-note-link.js'), 'utf8'), { window, document, URL });

    return {
        window,
        url: window.poznoteOpenedUrl,
        // The address a link has once it has been tapped
        tap(href, id = '') {
            const link = { id, href, getAttribute: () => link.href, setAttribute: (name, value) => { link.href = value; } };
            onClick({ target: { closest: () => link } });
            return link.href;
        },
    };
}

test('a phone asks for the note, a computer does not', () => {
    const url = 'index.php?note=12&newtab=1&workspace=Work';
    assert.equal(load({ width: 390 }).url(url), url + '&scroll=1');
    assert.equal(load({ width: 800 }).url(url), url + '&scroll=1');
    assert.equal(load({ width: 801 }).url(url), url);
});

test('the flag goes before the section, once, and leaves when the window is wide', () => {
    const page = load();
    const once = page.url('index.php?note=12#section-setup');
    assert.equal(once, 'index.php?note=12&scroll=1#section-setup');
    assert.equal(page.url(once), once);
    page.window.innerWidth = 1280;
    assert.equal(page.url(once), 'index.php?note=12#section-setup');
});

test('a folder opened as a Kanban board is shown too', () => {
    const url = 'index.php?kanban=4&workspace=Work';
    assert.equal(load().url(url), url + '&scroll=1');
    assert.equal(load().tap(url), url + '&scroll=1');
    assert.equal(load({ width: 1280 }).url(url), url);
});

test('only an address of this Poznote that names a note or a folder changes', () => {
    const { url } = load();
    for (const other of [
        'index.php', 'index.php?workspace=Work', 'index.php?folder=Work', 'index.php?kanban=', 'index.php?note=', 'tasks.php?note=12', '#',
        'https://elsewhere.example/index.php?note=12', '/api/v1/notes/12/attachments/ab', 'mailto:a@b.example',
    ]) {
        assert.equal(url(other), other);
    }
    assert.equal(url('../index.php?note=12'), '../index.php?note=12&scroll=1');
});

test('a tapped link carries the flag, except in the app itself and on the Home link', () => {
    const href = 'index.php?note=12';
    assert.equal(load().tap(href), href + '&scroll=1');
    assert.equal(load({ appPage: true }).tap(href), href);
    assert.equal(load().tap(href, 'iconSidebarHomeBtn'), href);
});

test('every page gets it from the icon rail', () => {
    assert.match(fs.readFileSync(path.join(SRC, 'icon_sidebar.php'), 'utf8'), /js\/mobile-note-link\.js/);
});
