'use strict';

// "Clear formatting", "None" in the colour palettes and the format buttons
// (clearSpanChanges() and wrapSelectionChanges() of
// build/markdown-editor/src/live-preview.js), run on the editor's bundle
// without a browser. In each case, [[ ]] marks the selected text.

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

function readMarked(marked) {
    const from = marked.indexOf('[[');
    const to = marked.indexOf(']]') - 2;
    return [marked.replace('[[', '').replace(']]', ''), from, to];
}

function clear(marked, property) {
    return page.PoznoteMarkdownCodeMirror.clearFormattingInText(...readMarked(marked), property);
}

function checkToggle(prefix, suffix, cases) {
    for (const [marked, expected] of cases) {
        assert.strictEqual(page.PoznoteMarkdownCodeMirror.toggleFormatInText(...readMarked(marked), prefix, suffix), expected, marked);
    }
}

function check(cases, property) {
    for (const [marked, expected] of cases) {
        assert.strictEqual(clear(marked, property), expected, marked);
    }
}

test('nested formats all go, on whichever side of their markers the selection ends', () => {
    check([
        ['[[**<u>abc</u>**]]', 'abc'],
        ['**[[<u>abc</u>]]**', 'abc'],
        ['**<u>[[abc]]</u>**', 'abc'],
        ['***[[abc]]***', 'abc'],
        ['**==[[abc]]==**', 'abc'],
        ['<span style="color: red">**[[abc]]**</span>', 'abc'],
        ['<span style="color: red"><span style="background-color: yellow">[[abc]]</span></span>', 'abc'],
        ['~~_`[[abc]]`_~~', 'abc'],
        ['# ***[[abc]]***', '# abc'],
        ['<p align="center">**<u>[[abc]]</u>**</p>', '<p align="center">abc</p>']
    ]);
});

test('text around the selection keeps its formats, with markers that are read', () => {
    check([
        ['**one [[two]] three**', '**one** two **three**'],
        ['**one *[[two]]* three**', '**one** two **three**'],
        ['***a[[b]]c***', '***a***b***c***'],
        ['**<u>a[[b]]c</u>**', '<u>**a**</u>b<u>**c**</u>'],
        ['_a[[b]]c_', '*a*b*c*'],
        ['_one [[two]] three_', '_one_ two _three_'],
        // stars between a bracket and a letter are not read
        ['**(a)[[b]]**', '**(a**)b']
    ]);
});

test('a link stays, in one piece', () => {
    check([
        ['[**[[link]]**](http://a.b)', '[link](http://a.b)'],
        ['**one [[[link](http://a.b)]] end**', '**one** [link](http://a.b) **end**'],
        ['**one [l[[in]]k](http://a.b) end**', '**one** [**l**in**k**](http://a.b) **end**']
    ]);
});

test('formats that go on over a line break', () => {
    check([
        ['**[[one\ntwo]]**', 'one\ntwo'],
        ['**[[one]]\ntwo**', 'one\n**two**'],
        ['> **one\n> [[two]]**', '> **one**\n> two'],
        ['<u>[[one\ntwo]]</u>', 'one\ntwo'],
        ['==[[one\ntwo]]==', 'one\ntwo'],
        ['[[- **a**\n- *b*\n\n| **c** | <u>d</u> |\n|---|---|\n| ~~e~~ | f |]]', '- a\n- b\n\n| c | d |\n|---|---|\n| e | f |']
    ]);
});

test('what was inline code stays the text it showed', () => {
    check([
        ['`[[a*b*c]]`', 'a\\*b\\*c'],
        ['`[[<u>x</u>]]`', '\\<u>x\\</u>'],
        ['| `[[a\\|b]]` |\n|---|', '| a\\|b |\n|---|']
    ]);
});

test('"None" takes the colour only', () => {
    check([
        ['<span style="color: red">**[[abc]]**</span>', '**abc**'],
        ['<span style="color: red">**a[[b]]c**</span>', '<span style="color: red">**a**</span>**b**<span style="color: red">**c**</span>'],
        ['==a **[[b]]**==', '==a **b**==']
    ], 'color');
    check([
        ['==a **[[b]]**==', '==a== **b**'],
        ['<span style="color: red">==[[b]]==</span>', '<span style="color: red">b</span>']
    ], 'background-color');
});

test('nothing to clear, nothing changes', () => {
    check([
        ['# a [[b]] **c**', '# a b **c**'],
        ['a \\*[[b]]\\*', 'a \\*b\\*'],
        ['```js\n[[**a**]]\n```', '```js\n**a**\n```']
    ]);
});

test('a format button takes its format off, nested in others or not', () => {
    checkToggle('**', '**', [
        ['**[[abc]]**', 'abc'],
        ['**<u>[[abc]]</u>**', '<u>abc</u>'],
        ['**<u>[[abc</u>**]]', '<u>abc</u>'],
        ['**==[[abc]]==**', '==abc=='],
        ['***[[abc]]***', '*abc*'],
        ['__[[abc]]__', 'abc'],
        ['**[[one]] two**', 'one **two**'],
        ['**[[one]]\ntwo**', 'one\n**two**'],
        ['**[[one\ntwo]]**', 'one\ntwo'],
        ['| **<u>[[abc]]</u>** | x |\n|---|---|', '| <u>abc</u> | x |\n|---|---|']
    ]);
    checkToggle('*', '*', [['***[[abc]]***', '**abc**'], ['_[[abc]]_', 'abc']]);
    checkToggle('<u>', '</u>', [['**<u>[[abc]]</u>**', '**abc**']]);
    checkToggle('`', '`', [['`[[a*b*c]]`', 'a*b*c']]);
});

test('a format button puts its format on, once', () => {
    checkToggle('**', '**', [
        ['a [[b]] c', 'a **b** c'],
        ['*[[abc]]*', '***abc***'],
        ['[[a **b** c]]', '**a b c**'],
        ['[[**a**\nb]]', '**a**\n**b**'],
        // inline code holds no format: the format goes around it
        ['a `b[[c]]d` e', 'a **`bcd`** e'],
        // the address of a link is not text
        ['[a](http://[[b.c]])', '[a](http://b.c)']
    ]);
});
