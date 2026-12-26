<?php
require_once dirname(__DIR__) . '/src/lib/html-sanitize.php';
require_once dirname(__DIR__) . '/src/markdown_parser.php';

// data-line is the line of the Markdown source an element comes from: a public
// share writes a ticked box, or an edited task, back to that line
// (PublicController::updateTask()), so a wrong number changes another task.
// js/markdown-parser.js numbers its lines the same way.

/** Fails unless every task and heading points at its own line of $source. */
function assertLinesOf(string $source, int $expected): void {
    $lines = explode("\n", $source);
    $html = parseMarkdown($source, ['attachment_cards' => true]);
    preg_match_all('/<input type="checkbox"[^>]* data-line="(\d+)"[^>]*> <span class="task-text" data-text="([^"]*)"/', $html, $tasks, PREG_SET_ORDER);
    preg_match_all('/<h[1-6] data-line="(\d+)">([^<]*)</', $html, $headings, PREG_SET_ORDER);
    foreach (array_merge($tasks, $headings) as $match) {
        assertContains($match[2], $lines[(int)$match[1]] ?? '(no such line)');
    }
    assertSame($expected, count($tasks) + count($headings));
}

test('a task after a fenced block points at its own line', function () {
    assertLinesOf("```bash\none\ntwo\n```\n\n- [ ] first\n- [ ] second\n- [ ] third\n- [ ] fourth\n\n# Title", 5);
    assertLinesOf("```mermaid\ngraph TD\nA-->B\n```\n\n- [ ] after a diagram", 1);
    assertLinesOf("- [ ] parent\n  ```\n  a\n\n  b\n  ```\n- [ ] next\n  - [ ] nested", 3);
});

test('a task after a display formula points at its own line', function () {
    assertLinesOf("\$\$\nx\ny\n\$\$\n\n- [ ] several lines\n\n\$\$z\$\$\n\n- [ ] one line\n\na \$\$z\$\$ b\n\n- [ ] in a sentence", 3);
});

test('a task after an embed or a card points at its own line', function () {
    assertLinesOf(
        "<div class=\"tasklist-embed\" data-task-embed=\"4\"><a href=\"index.php?note=4\">T</a></div>\n- [ ] one\n\n"
        . "![[Folder/Note]]\n\n- [ ] two\n[f.pdf](/api/v1/notes/3/attachments/abc)\n- [ ] three",
        3
    );
});

test('inline markup written on several lines does not move the lines after it', function () {
    assertLinesOf(
        "a \$b\nc\$ d\n\n- [ ] one\n\n[l](https://a.b \"ti\ntle\")\n\n- [ ] two\n\n"
        . "<span\n style=\"color:red\">x</span>\n\n- [ ] three\n\n<video src=\"https://a.b/c.mp4\"\ncontrols></video>\n\n- [ ] four",
        4
    );
});
