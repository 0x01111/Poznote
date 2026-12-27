<?php
require_once dirname(__DIR__) . '/src/markdown_parser.php';

// js/markdown-parser.js draws the preview, markdown_parser.php the public pages
// and the exports, and they must agree. Both suites read the same cases (see
// tests/js/markdown-parser.test.js): "html" is what the two give, "html_php"
// is there when this one differs on purpose (a note link opens a new tab on a
// public page, a task carries its source text, a table has no scroll box...).

foreach (json_decode((string)file_get_contents(__DIR__ . '/fixtures/markdown-parsers.json'), true, 512, JSON_THROW_ON_ERROR) as $case) {
    test('shared case: ' . $case['name'], function () use ($case) {
        assertSame($case['html_php'] ?? $case['html'], parseMarkdown($case['markdown']));
    });
}
