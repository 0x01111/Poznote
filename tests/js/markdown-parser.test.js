'use strict';

// Run with: node --test tests/js/*.test.js
// Node's own test runner, no dependency, like tests/run.php on the PHP side.

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseMarkdown } = require('./load-parser.js');
const cases = require('../fixtures/markdown-parsers.json');

// js/markdown-parser.js draws the preview, markdown_parser.php the public pages
// and the exports, and they must agree. Both suites read the same cases (see
// tests/markdown-parsers.test.php): "html" is what the two give, "html_php"
// is there when the PHP one differs on purpose.
for (const { name, markdown, html } of cases) {
    test(`shared case: ${name}`, () => {
        assert.equal(parseMarkdown(markdown), html);
    });
    test(`shared case with Windows line ends: ${name}`, () => {
        assert.equal(parseMarkdown(markdown.replaceAll('\n', '\r\n')), html);
    });
}

// "." in a regex takes neither \r nor U+2028 / U+2029. A line the list rules
// took as the start of a list, but not as an item, kept the parser on it for
// ever and the tab stopped answering (follow-up of PR #1911).
const LINE_BREAKS = { 'a lone \\r': '\r', 'U+2028': '\u2028', 'U+2029': '\u2029' };
const MARKERS = ['a) ', 'a. ', 'A. ', 'i. ', 'I) ', '1. ', '- ', '- [ ] ', '> a) ', '> 1. ', '# ', '  a) '];

for (const [name, character] of Object.entries(LINE_BREAKS)) {
    test(`the parser ends on a line with ${name}`, () => {
        for (const marker of MARKERS) {
            for (const text of [`Pass${character}port`, `${character}Passport`, `Passport${character}`]) {
                const html = parseMarkdown(`before\n\n${marker}${text}\n${marker}Tickets\n\nafter`);
                assert.match(html, /Tickets/, JSON.stringify(marker + text));
                assert.match(html, /after/, JSON.stringify(marker + text));
            }
        }
    });
}

// The preview only: the PHP parser closes the first of these crosswise
test('bold and italic that end together', () => {
    assert.equal(parseMarkdown('**one *two***'), '<p data-line="0"><strong>one <em>two</em></strong></p>');
    assert.equal(parseMarkdown('*one **two***'), '<p data-line="0"><em>one <strong>two</strong></em></p>');
});

test('stars that never close do not slow the parser down', () => {
    // (parseMarkdown gives up after two seconds)
    for (const text of ['**' + 'a *b* '.repeat(3000), '** * '.repeat(3000), '**a * '.repeat(3000)]) {
        assert.ok(parseMarkdown(text).length > 0);
    }
});
