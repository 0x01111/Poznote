'use strict';

// Run with: node --test tests/js/*.test.js
// Tests multi-level ordered lists (1. / 1.1. / 2. / 2.1. / 3.) in both the
// source-level list handlers (src/public/js/markdown-lists-tables.js) and,
// when build/markdown-editor dependencies are installed, the CodeMirror list
// grammar and commands (build/markdown-editor/src/).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT_DIR = path.join(__dirname, '..', '..');
const JS_DIR = path.join(ROOT_DIR, 'src', 'public', 'js');

function createListEditingHarness(initialContent, selectionStart, selectionEnd = selectionStart) {
    let currentText = initialContent;
    let currentSelection = { start: selectionStart, end: selectionEnd };

    const editorDiv = {
        childNodes: [],
        get textContent() {
            return currentText;
        },
        set textContent(val) {
            currentText = String(val);
        },
        get innerText() {
            return currentText;
        },
        setAttribute() {},
        removeAttribute() {},
        getAttribute() {
            return null;
        },
        classList: { toggle() {}, remove() {}, contains() { return false; } },
        dispatchEvent() {},
        focus() {}
    };

    const noteEntry = {
        id: 'entry1',
        attributes: {},
        setAttribute(name, value) {
            this.attributes[name] = String(value);
        },
        getAttribute(name) {
            return this.attributes[name] || null;
        }
    };

    const page = {
        console,
        URL,
        Event: class Event { constructor(type) { this.type = type; } },
        Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
        setTimeout: fn => fn(),
        clearTimeout() {},
        location: { origin: 'http://localhost', href: 'http://localhost/index.php' },
        document: {
            body: { getAttribute: () => '0', classList: { contains: () => false } }
        }
    };
    page.window = page;
    vm.createContext(page);

    for (const file of ['markdown-source.js', 'markdown-editor.js', 'markdown-lists-tables.js']) {
        vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), page, { filename: file });
    }

    // Override DOM-dependent selection/text helpers with deterministic in-memory state
    page.normalizeContentEditableText = () => currentText;
    page.getSelectionOffsetsInTextElement = () => ({ start: currentSelection.start, end: currentSelection.end });
    page.updateMarkdownEditorContent = (_ed, entry, _id, content, selStart, selEnd) => {
        currentText = content;
        currentSelection = { start: selStart, end: selEnd };
        entry.setAttribute('data-markdown-content', content);
    };

    return {
        page,
        get text() {
            return currentText;
        },
        get selection() {
            return currentSelection;
        },
        setSelection(start, end = start) {
            currentSelection = { start, end };
        },
        pressTab(shiftKey = false) {
            let prevented = false;
            const handled = page.handleMarkdownOrderedListTab({
                key: 'Tab',
                shiftKey,
                ctrlKey: false,
                metaKey: false,
                altKey: false,
                preventDefault() { prevented = true; },
                stopPropagation() {}
            }, editorDiv, noteEntry, '1');
            return { handled, prevented, text: currentText, selection: currentSelection };
        },
        pressEnter() {
            let prevented = false;
            const handled = page.handleMarkdownOrderedListEnter({
                key: 'Enter',
                shiftKey: false,
                ctrlKey: false,
                metaKey: false,
                altKey: false,
                preventDefault() { prevented = true; },
                stopPropagation() {}
            }, editorDiv, noteEntry, '1');
            return { handled, prevented, text: currentText, selection: currentSelection };
        }
    };
}

test('Tab on the first item of an ordered list does not turn it into an indented code block', () => {
    const doc = '1. 第一条';
    const editor = createListEditingHarness(doc, doc.length);
    const result = editor.pressTab(false);
    assert.equal(result.handled, true);
    assert.equal(result.text, '1. 第一条');
});

test('Tab on an ordered item shifts its nested sub-items along and renumbers them', () => {
    const doc = [
        '1. 第一条',
        '    1.1. 一的子项',
        '2. 第二条',
        '    2.1. 二的子项',
        '3. 第三条'
    ].join('\n');
    const line3End = doc.indexOf('\n    2.1.');
    const editor = createListEditingHarness(doc, line3End);
    const result = editor.pressTab(false);
    assert.equal(result.handled, true);
    assert.equal(result.text, [
        '1. 第一条',
        '    1.1. 一的子项',
        '    1.2. 第二条',
        '        1.2.1. 二的子项',
        '2. 第三条'
    ].join('\n'));
});

test('Shift+Tab on a nested dotted item shifts its sub-items and renumbers following items', () => {
    const doc = [
        '1. 第一条',
        '    1.1. 子项一',
        '    1.2. 子项二',
        '        1.2.1. 孙项',
        '2. 原第二条',
        '    2.1. 原二子项'
    ].join('\n');
    const line3End = doc.indexOf('\n        1.2.1.');
    const editor = createListEditingHarness(doc, line3End);
    const result = editor.pressTab(true);
    assert.equal(result.handled, true);
    assert.equal(result.text, [
        '1. 第一条',
        '    1.1. 子项一',
        '2. 子项二',
        '    2.1. 孙项',
        '3. 原第二条',
        '    3.1. 原二子项'
    ].join('\n'));
});

test('Enter on an empty nested ordered item lifts one level up to the next top-level number', () => {
    const doc = [
        'keyword 提取问题：',
        '1. 目前是通过算法大模型代理网关走的',
        '    1.1. 顺便代码清理',
        '    1.2. '
    ].join('\n');
    const editor = createListEditingHarness(doc, doc.length);
    const result = editor.pressEnter();
    assert.equal(result.handled, true);
    assert.equal(result.text, [
        'keyword 提取问题：',
        '1. 目前是通过算法大模型代理网关走的',
        '    1.1. 顺便代码清理',
        '2. '
    ].join('\n'));
});

test('renumberMarkdownOrderedListLines keeps two blank-line-separated lists starting at 1 apart', () => {
    const { page } = createListEditingHarness('', 0);
    const lines = [
        '1. 第一列表一',
        '2. 第一列表二',
        '',
        '1. 第二列表一',
        '2. 第二列表二'
    ];
    assert.deepEqual(Array.from(page.renumberMarkdownOrderedListLines(lines)), lines);
});

const CM_MODULES_DIR = path.join(ROOT_DIR, 'build', 'markdown-editor', 'node_modules');
const hasCodeMirrorDeps = fs.existsSync(path.join(CM_MODULES_DIR, '@codemirror', 'state'));

test('CodeMirror multi-level ordered and dotted list grammar and commands', { skip: !hasCodeMirrorDeps }, async () => {
    const { pathToFileURL } = require('node:url');
    const cmImport = rel => import(pathToFileURL(path.join(ROOT_DIR, rel)).href);

    const { EditorState, EditorSelection } = await cmImport('build/markdown-editor/node_modules/@codemirror/state/dist/index.js');
    const { markdown, markdownLanguage } = await cmImport('build/markdown-editor/node_modules/@codemirror/lang-markdown/dist/index.js');
    const { ensureSyntaxTree } = await cmImport('build/markdown-editor/node_modules/@codemirror/language/dist/index.js');
    const {
        letteredListSyntax,
        continueLetteredList,
        indentLetteredItems,
        liftEmptyItem
    } = await cmImport('build/markdown-editor/src/lettered-list.js');
    const { previewListSyntax } = await cmImport('build/markdown-editor/src/list-grammar.js');
    const { listNumbersFilter } = await cmImport('build/markdown-editor/src/list-numbers.js');

    function makeEditor(doc, pos = doc.length, live = false) {
        let state = EditorState.create({
            doc,
            selection: EditorSelection.cursor(pos),
            extensions: [
                markdown({ base: markdownLanguage, extensions: [letteredListSyntax, previewListSyntax], addKeymap: false }),
                ...(live ? [listNumbersFilter] : [])
            ]
        });
        ensureSyntaxTree(state, state.doc.length, 1000);
        return {
            get state() { return state; },
            dispatch(tr) {
                state = tr && 'state' in tr ? tr.state : state.update(tr).state;
                ensureSyntaxTree(state, state.doc.length, 1000);
            }
        };
    }

    // 1. LetteredList.composite: a nested "    1.1." list closes before a sibling "    a." list at indent 4
    {
        const view = makeEditor('1. 一\n    1.1. 子一\n    ', undefined, true);
        const pos = view.state.doc.length;
        view.dispatch({
            changes: { from: pos, insert: 'a. 字母' },
            selection: { anchor: pos + 5 },
            userEvent: 'input.type'
        });
        assert.equal(view.state.doc.toString(), '1. 一\n    1.1. 子一\n    a. 字母');
    }

    // 2. Source / Split mode (live=false): Enter on empty "    1.2. " lifts to "2. ", and after "    2.2. " lifts to "3. "
    {
        const doc1 = [
            'keyword 提取问题：',
            '1. 目前是通过算法大模型代理网关走的，改为直链，增加备用模型，模型可以配置',
            '    1.1. 顺便代码清理'
        ].join('\n');
        const view = makeEditor(doc1, doc1.length, false);
        assert.equal(continueLetteredList(view), true);
        assert.ok(view.state.doc.toString().endsWith('\n    1.2. '));

        // Second Enter on empty "    1.2. " lifts one level up to "2. " instead of wiping out the line
        assert.equal(continueLetteredList(view), true);
        assert.equal(view.state.doc.toString(), doc1 + '\n2. ');
    }

    // 3. Source / Split mode (live=false): lifting empty "    1.2. " above an existing "2. 第二条\n    2.1. 子项" renumbers following items
    {
        const doc2 = [
            '1. 第一条',
            '    1.1. 子项一',
            '    1.2. ',
            '2. 第二条',
            '    2.1. 子项二'
        ].join('\n');
        const line3End = doc2.indexOf('\n2. 第二条');
        const view = makeEditor(doc2, line3End, false);
        assert.equal(continueLetteredList(view), true);
        assert.equal(view.state.doc.toString(), [
            '1. 第一条',
            '    1.1. 子项一',
            '2. ',
            '3. 第二条',
            '    3.1. 子项二'
        ].join('\n'));
    }

    // 4. Source / Split mode (live=false): indentLetteredItems returns false on dotted items so ordered Tab handler renumbers the list
    {
        const doc3 = '1. 第一条\n    1.1. 子项一\n    1.2. 子项二\n2. 原第二条';
        const line3End = doc3.indexOf('\n2. 原第二条');
        const view = makeEditor(doc3, line3End, false);
        assert.equal(indentLetteredItems(view, true, false), false);
    }

    // 5. Live mode (live=true): full 1. -> 1.1. -> 2. -> 2.1. -> 3. -> 4. sequence produces clean 0-indent 3. and 4.
    {
        const start = 'keyword 提取问题：\n1. 目前是通过算法大模型代理网关走的';
        const view = makeEditor(start, start.length, true);
        // Enter -> "2. ", Tab -> "    1.1. "
        view.dispatch({ changes: { from: view.state.doc.length, insert: '\n2. ' }, selection: { anchor: view.state.doc.length + 4 }, userEvent: 'input' });
        assert.equal(indentLetteredItems(view, false, true), true);
        const p1 = view.state.selection.main.head;
        view.dispatch({ changes: { from: p1, insert: '顺便代码清理' }, selection: { anchor: p1 + 6 }, userEvent: 'input.type' });
        // Enter -> "    1.2. ", Enter (lift) -> "2. "
        assert.equal(continueLetteredList(view), true);
        assert.equal(liftEmptyItem(view, view.state.doc.lineAt(view.state.selection.main.head)), true);
        const p2 = view.state.selection.main.head;
        view.dispatch({ changes: { from: p2, insert: '针对性的优化' }, selection: { anchor: p2 + 6 }, userEvent: 'input.type' });
        // Enter -> "3. ", Tab -> "    2.1. "
        view.dispatch({ changes: { from: view.state.doc.length, insert: '\n3. ' }, selection: { anchor: view.state.doc.length + 4 }, userEvent: 'input' });
        assert.equal(indentLetteredItems(view, false, true), true);
        const p3 = view.state.selection.main.head;
        view.dispatch({ changes: { from: p3, insert: ' 提取keyword 的时候，简称需要转为全称' }, selection: { anchor: p3 + 23 }, userEvent: 'input.type' });
        // Enter -> "    2.2.  ", Enter (lift) -> "3. "
        assert.equal(continueLetteredList(view), true);
        assert.equal(liftEmptyItem(view, view.state.doc.lineAt(view.state.selection.main.head)), true);
        const p4 = view.state.selection.main.head;
        view.dispatch({ changes: { from: p4, insert: '先不大的修改' }, selection: { anchor: p4 + 6 }, userEvent: 'input.type' });
        view.dispatch({ changes: { from: view.state.doc.length, insert: '\n4. 第四条' }, selection: { anchor: view.state.doc.length + 7 }, userEvent: 'input' });

        assert.equal(view.state.doc.toString(), [
            'keyword 提取问题：',
            '1. 目前是通过算法大模型代理网关走的',
            '    1.1. 顺便代码清理',
            '2. 针对性的优化',
            '    2.1.  提取keyword 的时候，简称需要转为全称',
            '3. 先不大的修改',
            '4. 第四条'
        ].join('\n'));
    }
});
