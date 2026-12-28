'use strict';

// Alt+ArrowUp / Alt+ArrowDown in a list, and text typed in the middle of one
// (list-move.js and list-numbers.js of build/markdown-editor/src, discussion
// #1903), run on the editor's bundle without a browser. In each case, | is the
// caret and [[ ]] a selection; the lines of a note are written with " / ".

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BUNDLE = path.join(__dirname, '..', '..', 'src', 'public', 'js', 'codemirror-dist', 'markdown-codemirror.iife.js');

// (the bundle only looks at these when it is loaded)
const element = () => ({ style: {}, setAttribute() {}, appendChild() {}, classList: { add() {} } });
const page = {
    console, setTimeout, clearTimeout,
    navigator: { userAgent: '', vendor: '', platform: '', maxTouchPoints: 0 },
    document: { documentElement: element(), body: element(), createElement: element, addEventListener() {} },
    addEventListener() {}
};
page.window = page;
vm.createContext(page);
vm.runInContext(fs.readFileSync(BUNDLE, 'utf8'), page, { filename: BUNDLE });

const UP = 'Alt-ArrowUp';
const DOWN = 'Alt-ArrowDown';
const toText = lines => lines.split('/').map(line => line.replace(/^ | $/g, '')).join('\n');
const toLines = text => text.split('\n').join(' / ').replace(/ {2,}/g, ' ').trim();

function steps(marked, list) {
    const text = toText(marked);
    const from = text.search(/\||\[\[/);
    const to = text.includes(']]') ? text.indexOf(']]') - 2 : from;
    const plain = text.replace(/\||\[\[|\]\]/g, '');
    return [...page.PoznoteMarkdownCodeMirror.editListsInText(plain, from, to, list)].map(toLines);
}

test('an item moved out of its list starts at 1, whichever way it goes', () => {
    const away = [
        '1. a / 2. b / / 1. c / Test / / R',
        '1. a / 2. b / / Test / 1. c / / R',
        '1. a / 2. b / / Test / / 1. c / R'
    ];
    assert.deepStrictEqual(steps('1. a / 2. b / 3. c| / / Test / / R', [DOWN, DOWN, DOWN, UP, UP, UP]),
        [...away, away[1], away[0], '1. a / 2. b / 3. c / / Test / / R']);
});

test('a lettered item never turns into text', () => {
    assert.deepStrictEqual(steps('a. x / b. y / c. z| / / Test', [DOWN, DOWN, UP, UP]), [
        'a. x / b. y / / a. z / Test',
        'a. x / b. y / / Test / a. z',
        'a. x / b. y / / a. z / Test',
        'a. x / b. y / c. z / / Test'
    ]);
    // (the ones left behind when the first item goes)
    assert.deepStrictEqual(steps('Intro / / a. x| / b. y / c. z', [UP, UP, DOWN, DOWN]), [
        'Intro / a. x / / b. y / c. z',
        'a. x / Intro / / a. y / b. z',
        'Intro / a. x / / b. y / c. z',
        'Intro / / a. x / b. y / c. z'
    ]);
});

test('text put in the middle of a list cuts it in two', () => {
    const gap = '1. a\n2. b\n\n'.length;
    assert.deepStrictEqual(steps('1. a / 2. b| / / / / 3. c / 4. d', [{ from: gap, insert: 'T' }]), ['1. a / 2. b / / T / / 1. c / 2. d']);
    assert.deepStrictEqual(steps('a. x / b. y| / / / / c. z / d. w', [{ from: gap, insert: 'T' }]), ['a. x / b. y / / T / / a. z / b. w']);
    assert.deepStrictEqual(steps('a. x / b. y / c. z / Test|', [UP, UP, DOWN, DOWN]), [
        'a. x / b. y / Test / a. z',
        'a. x / Test / a. y / b. z',
        'a. x / b. y / Test / a. z',
        'a. x / b. y / c. z / Test'
    ]);
});

test('an item that joins a list takes its number there', () => {
    assert.deepStrictEqual(steps('1. a| / / 1. x / 2. y', [DOWN, DOWN]), ['/ 1. a / 2. x / 3. y', '/ 1. x / 2. a / 3. y']);
});

test('a list started at another number on purpose keeps it', () => {
    assert.deepStrictEqual(steps('Intro / / 12. a / 13. b| / 14. c', [UP]), ['Intro / / 12. b / 13. a / 14. c']);
    assert.deepStrictEqual(steps('1. a / / Test| / / 12. x / 13. y', [UP]), ['1. a / Test / / / 12. x / 13. y']);
});

test('several selected items keep their order and their markers', () => {
    assert.deepStrictEqual(steps('[[a. x / b. y]] / / Test', [DOWN, DOWN]), ['/ a. x / b. y / Test', '/ Test / a. x / b. y']);
});
