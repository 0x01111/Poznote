<?php
lib('checklists');

test('markdown checklist items are read with their state', function () {
    $items = extractMarkdownChecklistItems("- [x] fait\n- [ ] a faire\ndu texte");
    assertSame(2, count($items));
    assertSame('fait', $items[0]['text']);
    assertTrue($items[0]['completed']);
    assertFalse($items[1]['completed']);
});

test('text that is not a checklist yields no items', function () {
    assertSame([], extractMarkdownChecklistItems("juste un paragraphe\n\net un autre"));
});

// buildNoteCardPreview() reads the note's file: point it at a temp one. The
// stub only wins when no earlier test file loaded functions.php; otherwise the
// real helper answers with the entries folder, which a fresh checkout lacks.
if (!function_exists('getEntryFilename')) {
    function getEntryFilename($id, $type) {
        return sys_get_temp_dir() . '/poznote-test-entry-' . (int)$id . '.txt';
    }
}

function cardPreviewOf(string $content, string $type, bool $withSearch = true): array {
    $file = getEntryFilename(987654, $type);
    $dir = dirname($file);
    $madeDirs = [];
    for ($d = $dir; !is_dir($d); $d = dirname($d)) {
        array_unshift($madeDirs, $d);
    }
    if ($madeDirs !== []) {
        mkdir($dir, 0777, true);
    }
    file_put_contents($file, $content);
    try {
        return buildNoteCardPreview(987654, $type, $withSearch);
    } finally {
        @unlink($file);
        foreach (array_reverse($madeDirs) as $d) {
            @rmdir($d);
        }
    }
}

test('a markdown card excerpt gives the heading level of each line', function () {
    foreach ([true, false] as $withSearch) {
        $preview = cardPreviewOf("# Title\n\nSome **text**\n\n### Sub part\n- item", 'markdown', $withSearch);
        assertSame("Title\nSome text\nSub part\n- item", $preview['text']);
        assertSame([1, 0, 3, 0], $preview['headings']);
    }
    assertSame('Title Some text Sub part - item', cardPreviewOf("# Title\n\nSome **text**\n\n### Sub part\n- item", 'markdown')['search']);
});

test('a heading emptied by the excerpt takes no line', function () {
    $preview = cardPreviewOf("## ![photo](attachments/1.png)\ntext\n## Next", 'markdown');
    assertSame("text\nNext", $preview['text']);
    assertSame([0, 2], $preview['headings']);
});

test('heading levels stop where the excerpt is cut', function () {
    $preview = cardPreviewOf("# One\n" . str_repeat('word ', 60) . "\n## Two", 'markdown');
    assertSame([1, 0], $preview['headings']);
});

test('an excerpt without a heading has no levels', function () {
    assertSame(null, cardPreviewOf("plain\n#tag and # in a line", 'markdown')['headings']);
    assertSame(null, cardPreviewOf('<h1>Title</h1><p>text</p>', 'note')['headings']);
});

/** The text of a card for each Markdown source. */
function assertCardTexts(array $cases): void {
    foreach ($cases as $source => $text) {
        assertSame($text, cardPreviewOf((string)$source, 'markdown', false)['text'], (string)$source);
    }
}

test('a card keeps the text around "<" and ">"', function () {
    assertCardTexts([
        'I <3 you, and the rest' => 'I <3 you, and the rest',
        'clone <your-url> then stop' => 'clone <your-url> then stop',
        'if a < b and c > d then stop' => 'if a < b and c > d then stop',
        'run `if (a<b)` then stop' => 'run if (a<b) then stop',
        "```java\nList<String> x = **y**;\n# z\n```\nafter" => "List<String> x = **y**;\n# z\nafter",
        'before \<script>alert(1)\</script> after' => 'before <script>alert(1)</script> after',
        'see <https://example.com/a_b_c> now' => 'see https://example.com/a_b_c now',
    ]);
});

test('a card leaves out the HTML a note is written with', function () {
    assertCardTexts([
        '<u>one</u> <span style="color:red">two</span> three' => 'one two three',
        'a<br>b' => "a\nb",
        "<!-- col-widths: 120,auto -->\n<p align=\"center\">c</p>" => 'c',
        '<div class="note-embed" data-note-embed="12" data-section="^ab1"><a class="note-embed-link" href="index.php?note=12">Title</a></div>' => 'Title',
    ]);
});

test('a card shows no Markdown syntax', function () {
    assertCardTexts([
        '**a** *b* ***c*** ~~d~~ ==e== __f__ _g_ bo**ld**' => 'a b c d e f g bold',
        "**two\nlines**" => "two\nlines",
        "- [ ] open\n- [x] done\n1. [ ] third\n* bullet" => "☐ open\n☑ done\n☐ third\n- bullet",
        "| A | B |\n| --- | ---: |\n| 1 | 2 |" => "| A | B |\n| 1 | 2 |",
        "> [!NOTE] Title\n> body\n>> deeper" => "Title\nbody\ndeeper",
        "one\n\n---\n\ntwo ^abc123\n\n^def" => "one\ntwo",
        '![[Other note]] [[A|shown]] [[B#Part]] ![[C#^ab]]' => 'Other note shown B › Part C',
        '[a [b] c](https://ex.com/x_(y)) ![i](z.png){width=20} end' => 'a [b] c end',
        "> ```bash\n> ls > x\n> ```\n> end" => "ls > x\nend",
    ]);
});

test('what only looks like Markdown stays on a card', function () {
    assertCardTexts([
        'snake_case_name and https://ex.com/a_b_c_' => 'snake_case_name and https://ex.com/a_b_c_',
        'a == b and 3 ** 2 and x ** y, a password b***' => 'a == b and 3 ** 2 and x ** y, a password b***',
        '2 ^10' => '2 ^10',
        '\*not\* \# \[x\] C:\\\\Users' => '*not* # [x] C:\Users',
        '#tag' => '#tag',
    ]);
});
