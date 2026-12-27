<?php
lib('card-previews');

// The dashboard keeps the previews of its cards in the database instead of
// reading every note file on each load. What must hold: a card never shows an
// old preview, and a cache that cannot be read or written changes nothing but
// the time it takes.

/** A database, a folder of note files, and a count of the previews made. */
function cardPreviewsFixture(): array
{
    $con = new PDO('sqlite::memory:');
    $con->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $con->exec('PRAGMA foreign_keys = ON');
    $con->exec('CREATE TABLE entries (id INTEGER PRIMARY KEY)');
    $con->exec('CREATE TABLE note_previews (note_id INTEGER PRIMARY KEY, stamp TEXT NOT NULL, preview TEXT NOT NULL,
        FOREIGN KEY(note_id) REFERENCES entries(id) ON DELETE CASCADE)');
    $dir = sys_get_temp_dir() . '/poznote-previews-' . bin2hex(random_bytes(6));
    mkdir($dir);
    $made = new ArrayObject();
    $page = static function (string $code = 'v1') use ($con, $dir, $made): PoznoteCardPreviews {
        return new PoznoteCardPreviews(
            $con,
            static function (int $id, string $type) use ($dir, $made): array {
                $made[] = $id;
                return ['text' => (string)@file_get_contents("$dir/$id"), 'tasks' => null, 'image' => null, 'headings' => [0, 2]];
            },
            static fn(int $id, string $type): string => "$dir/$id",
            $code
        );
    };
    $write = static function (int $id, string $text, int $ago = 100) use ($con, $dir): void {
        file_put_contents("$dir/$id", $text);
        touch("$dir/$id", time() - $ago);
        clearstatcache();
        $con->exec("INSERT OR IGNORE INTO entries (id) VALUES ($id)");
    };
    return [$con, $page, $write, $made, $dir];
}

/** One page load: the previews of these notes, then saved. */
function cardPreviewsLoad(PoznoteCardPreviews $previews, array $ids, string $type = 'markdown'): array
{
    $previews->load($ids);
    $texts = [];
    foreach ($ids as $id) {
        $texts[$id] = $previews->get($id, $type);
    }
    $previews->save();
    return $texts;
}

function cardPreviewsCleanup(string $dir): void
{
    array_map('unlink', glob("$dir/*") ?: []);
    rmdir($dir);
}

test('a second load gives the same previews without reading the notes', function () {
    [$con, $page, $write, $made, $dir] = cardPreviewsFixture();
    $write(1, 'un “été” / 日本');
    $write(2, 'deux');
    $first = cardPreviewsLoad($page(), [1, 2]);
    assertSame(2, count($made));
    assertSame($first, cardPreviewsLoad($page(), [1, 2]));
    assertSame(2, count($made), 'nothing made again');
    cardPreviewsCleanup($dir);
});

test('a changed note is read again, whatever wrote it', function () {
    [$con, $page, $write, $made, $dir] = cardPreviewsFixture();
    $write(1, 'avant');
    cardPreviewsLoad($page(), [1]);
    $write(1, 'apres une modification', 100);
    assertSame('apres une modification', cardPreviewsLoad($page(), [1])[1]['text'], 'another size, same time');
    $write(1, 'APRES UNE MODIFICATION', 50);
    assertSame('APRES UNE MODIFICATION', cardPreviewsLoad($page(), [1])[1]['text'], 'another time, same size');
    cardPreviewsCleanup($dir);
});

test('a note written a moment ago is not kept yet', function () {
    [$con, $page, $write, $made, $dir] = cardPreviewsFixture();
    $write(1, 'aaaa', 0);
    cardPreviewsLoad($page(), [1]);
    $write(1, 'bbbb', 0);
    assertSame('bbbb', cardPreviewsLoad($page(), [1])[1]['text'], 'same size within the same second');
    assertSame(0, (int)$con->query('SELECT COUNT(*) FROM note_previews')->fetchColumn());
    cardPreviewsCleanup($dir);
});

test('other code, or another note type, makes the previews again', function () {
    [$con, $page, $write, $made, $dir] = cardPreviewsFixture();
    $write(1, 'texte');
    cardPreviewsLoad($page('v1'), [1]);
    cardPreviewsLoad($page('v2'), [1]);
    assertSame(2, count($made));
    cardPreviewsLoad($page('v2'), [1], 'tasklist');
    assertSame(3, count($made));
    cardPreviewsCleanup($dir);
});

test('more notes than one query takes, a missing file and broken text are all served', function () {
    [$con, $page, $write, $made, $dir] = cardPreviewsFixture();
    $ids = range(1, 1100);
    foreach ($ids as $id) {
        $write($id, "note $id");
    }
    $write(1101, "caf\xE9");
    $ids[] = 1101;
    $ids[] = 1102; // no file
    $first = cardPreviewsLoad($page(), $ids);
    $madeFirst = count($made);
    assertSame($first, cardPreviewsLoad($page(), $ids));
    assertSame($madeFirst + 2, count($made), 'only the two that cannot be kept');
    cardPreviewsCleanup($dir);
});

test('a deleted note takes its preview with it, and is never kept', function () {
    [$con, $page, $write, $made, $dir] = cardPreviewsFixture();
    $write(1, 'un');
    $write(2, 'deux');
    cardPreviewsLoad($page(), [1]);
    $previews = $page();
    $previews->load([1, 2]);
    $previews->get(1, 'markdown');
    $previews->get(2, 'markdown');
    $con->exec('DELETE FROM entries');
    $previews->save();
    assertSame(0, (int)$con->query('SELECT COUNT(*) FROM note_previews')->fetchColumn());
    cardPreviewsCleanup($dir);
});

test('a read-only or missing cache only costs time', function () {
    [$con, $page, $write, $made, $dir] = cardPreviewsFixture();
    $write(1, 'un');
    $con->exec('PRAGMA query_only = ON');
    assertSame('un', cardPreviewsLoad($page(), [1])[1]['text']);
    $con->exec('PRAGMA query_only = OFF');
    assertSame(0, (int)$con->query('SELECT COUNT(*) FROM note_previews')->fetchColumn());

    $con->exec('DROP TABLE note_previews');
    $log = ini_set('error_log', '/dev/null');
    assertSame('un', cardPreviewsLoad($page(), [1])[1]['text']);
    ini_set('error_log', (string)$log);
    assertFalse($con->inTransaction());
    cardPreviewsCleanup($dir);
});

test('an update keeps the previews as long as the code that makes them is the same', function () {
    [, , , , $dir] = cardPreviewsFixture();
    file_put_contents("$dir/a.php", '<?php // un');
    $files = ["$dir/a.php"];
    $stamp = poznoteCardPreviewCodeStamp($files);

    // A new image dates its files anew
    touch("$dir/a.php", time() - 86400);
    clearstatcache();
    assertSame($stamp, poznoteCardPreviewCodeStamp($files));

    file_put_contents("$dir/a.php", '<?php // deux');
    assertTrue($stamp !== poznoteCardPreviewCodeStamp($files));

    // Its own files are read
    assertTrue(poznoteCardPreviewCodeStamp() !== poznoteCardPreviewCodeStamp(['/nowhere/a.php', '/nowhere/b.php', '/nowhere/c.php']));
    cardPreviewsCleanup($dir);
});
