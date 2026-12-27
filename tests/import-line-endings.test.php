<?php
lib('html-sanitize', 'tasklists');
require_once dirname(__DIR__) . '/src/import_helpers.php';

// Follow-up of PR #1911: a file written on Windows ends its lines with \r\n
// (an old Mac one with \r). The import stores \n, what the editor writes and
// what everything reading a stored note looks for.

// The quota checks read master.db; these tests have no account and no limit.
if (!function_exists('poznoteCheckNoteQuota')) {
    function poznoteCheckNoteQuota(PDO $con, int $newNotes = 1): ?string { return null; }
    function poznoteCheckStorageQuota(int $additionalBytes = 0): ?string { return null; }
    function poznoteGetUserQuotaLimits(): array { return ['max_notes' => 0, 'max_storage_bytes' => 0]; }
}

/** Imports one file into an empty database: [the stored column, the note file, the title]. */
function importedLineEndings(string $fileName, string $content): array {
    $con = new PDO('sqlite::memory:');
    $con->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $con->exec('CREATE TABLE entries (id INTEGER PRIMARY KEY, heading TEXT, entry TEXT, folder TEXT, folder_id INTEGER,
        workspace TEXT, type TEXT, tags TEXT, favorite INTEGER, created TEXT, updated TEXT, trash INTEGER)');
    $dir = sys_get_temp_dir() . '/poznote-import-' . bin2hex(random_bytes(6));
    mkdir($dir);
    try {
        $extension = pathinfo($fileName, PATHINFO_EXTENSION);
        $result = importSingleNoteFile($con, $content, $fileName, $extension, 'Poznote', null, null, $dir);
        assertSame(true, $result['success']);
        $row = $con->query('SELECT heading, entry FROM entries')->fetch(PDO::FETCH_ASSOC);
        $files = glob($dir . '/*');
        return [$row['entry'], file_get_contents($files[0]), $row['heading']];
    } finally {
        array_map('unlink', glob($dir . '/*'));
        rmdir($dir);
    }
}

test('a Markdown file written on Windows is stored with \n line ends', function () {
    $expected = "# Setup\n\n```bash\n# as root\n```\n\na) Passport\nb) Tickets\n";
    [$column, $file] = importedLineEndings('Packing.md', str_replace("\n", "\r\n", $expected));
    assertSame($expected, $column);
    assertSame($expected, $file);
});

test('so is a file with lone \r line ends', function () {
    [$column, $file] = importedLineEndings('Mac.md', "one\rtwo\r\rthree");
    assertSame("one\ntwo\n\nthree", $column);
    assertSame("one\ntwo\n\nthree", $file);
});

test('front matter of a Windows file is read, and its text stored with \n', function () {
    [$column, , $title] = importedLineEndings('x.md', "---\r\ntitle: Trip\r\n---\r\nbody\r\nmore\r\n");
    assertSame('Trip', $title);
    assertSame("body\nmore\n", $column);
});

test('a text file written on Windows keeps its lines', function () {
    [$column] = importedLineEndings('Notes.txt', "one\r\ntwo");
    assertNotContains("\r", $column);
    assertSame(2, count(explode("\n", trim($column))));
});

test('a file with \n line ends is stored as it is', function () {
    $text = "# A\n\n- b\n  - c\n\nend";
    [$column, $file] = importedLineEndings('Lf.md', $text);
    assertSame($text, $column);
    assertSame($text, $file);
});
