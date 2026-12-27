<?php
require_once dirname(__DIR__) . '/src/markdown_parser.php';

// A .md file written on Windows ends its lines with \r\n, and the import and
// the API store the note as it came. The app shows it right, since a browser
// turns \r\n into \n when it reads the page, but the public pages and the exports
// are drawn here from the stored text. js/markdown-parser.js does the same for
// the notes it gets from the API (an embedded note, the preview of a link).

function windowsLines(string $markdown): string {
    return str_replace("\n", "\r\n", $markdown);
}

test('a code block of a note written on Windows is a code block', function () {
    assertSame(
        "<p data-line=\"0\">Stop it:</p>\n"
        . "<pre data-language=\"bash\"><code class=\"language-bash\"># as root\n\nstop foo</code></pre>\n"
        . "<p data-line=\"8\">Done.</p>",
        parseMarkdown("Stop it:\r\n\r\n```bash\r\n# as root\r\n\r\nstop foo\r\n```\r\n\r\nDone.\r\n")
    );
});

test('the line endings do not change how a note is drawn', function () {
    $notes = [
        "# Title\n\nOne\ntwo\n\n- a\n  - b\n- [x] done\n\n> quote\n> more\n\n---\n\nEnd",
        "1. Step\n   ```\n   x\n   ```\n2. Next\n\n```mermaid\ngraph TD\nA-->B\n```",
        "| a | b |\n| --- | ---: |\n| 1 | 2 |\n\n\$\$\na + b\n\$\$\n\n    preformatted\n",
        "a) Passport\nb) Tickets\n\n![[Another note]]\n",
    ];
    foreach ($notes as $note) {
        assertSame(parseMarkdown($note), parseMarkdown(windowsLines($note)));
    }
});
