<?php
lib('workspaces');

// The last opened workspace was written again by every page load and every note
// opened, with the value already there: a wait on the disk each time.

test('a setting is written only when its value changes', function () {
    $con = new PDO('sqlite::memory:');
    $con->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $con->exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)');
    $writes = static fn(): int => (int)$con->query('SELECT total_changes()')->fetchColumn();
    $value = static fn() => $con->query("SELECT value FROM settings WHERE key = 'k'")->fetchColumn();

    assertTrue(poznoteWriteSettingIfChanged($con, 'k', 'Work'));
    assertSame('Work', $value());
    $before = $writes();
    assertTrue(poznoteWriteSettingIfChanged($con, 'k', 'Work'));
    assertSame($before, $writes(), 'the same value is not written again');
    assertTrue(poznoteWriteSettingIfChanged($con, 'k', 'work'));
    assertSame('work', $value(), 'another case is another workspace');
    $con->exec("UPDATE settings SET value = NULL WHERE key = 'k'");
    assertTrue(poznoteWriteSettingIfChanged($con, 'k', 'Work'));
    assertSame('Work', $value(), 'a null value is replaced');
});
