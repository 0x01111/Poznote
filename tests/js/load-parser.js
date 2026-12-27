'use strict';

// Loads the Markdown parser of the app (src/public/js/markdown-parser.js) in a
// context of its own, without a browser. Every parse has a time limit: a parser
// that never ends fails its test instead of hanging the run.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const JS_DIR = path.join(__dirname, '..', '..', 'src', 'public', 'js');
const PARSE_TIMEOUT_MS = 2000;

const page = { console, URL, location: { origin: 'http://localhost', href: 'http://localhost/index.php' } };
page.window = page;
vm.createContext(page);
for (const file of ['markdown-source.js', 'markdown-parser.js']) {
    vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), page, { filename: file });
}

function parseMarkdown(markdown) {
    page.testMarkdown = markdown;
    return vm.runInContext('parseMarkdown(testMarkdown)', page, { timeout: PARSE_TIMEOUT_MS });
}

module.exports = { parseMarkdown };
