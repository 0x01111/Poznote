<?php
lib('backlinks');

// Opening a note used to open the file of every other note of the account to
// look for links. poznoteMayLinkToNote() rules most of them out from the text
// the database holds, so what matters is that it never rules out a note that
// does link.

test('every form of link to the note is kept', function () {
    $heading = 'Été 100% "vu"';
    foreach ([
        'see [Alpha](index.php?note=12)',
        'see [Alpha](index.php?workspace=W&note=12#section-a)',
        '<a data-note-id="12">Alpha</a>',
        'see [[Été 100% "vu"]]',
        '[{"text":"index.php?note=12"}]',
    ] as $text) {
        assertTrue(poznoteMayLinkToNote($text, 12, $heading, false), $text);
    }
});

test('a note that cannot link is not read', function () {
    foreach ([
        'no link, the word note and the number 12',
        '[Beta](index.php?note=99) and [[Beta]]',
        'the title alone, Alpha',
    ] as $text) {
        assertFalse(poznoteMayLinkToNote($text, 12, 'Alpha', false), $text);
    }
});

test('a note whose column is empty is left to its file', function () {
    assertTrue(poznoteMayLinkToNote(null, 12, 'Alpha', false));
    assertTrue(poznoteMayLinkToNote('', 12, 'Alpha', false));
});

test('a diary link counts only when the note is a diary entry', function () {
    $text = '[day](diary.php?date=2026-12-27)';
    assertTrue(poznoteMayLinkToNote($text, 12, '2026-12-27', true));
    assertFalse(poznoteMayLinkToNote($text, 12, '2026-12-27', false));
});

test('an untitled note is not looked for as [[]]', function () {
    assertFalse(poznoteMayLinkToNote('an empty [[]] pair', 12, '', false));
});
