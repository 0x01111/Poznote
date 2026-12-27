<?php
/**
 * The card previews of an account's notes, kept in the database.
 *
 * The dashboard holds every note of its workspaces, so it used to read and
 * reduce every note file on each load: about 150 ms for a thousand notes, and
 * well over a second when the disk had not got them in memory.
 *
 * This is a cache, filled by the page that reads it and never by the code
 * that writes notes. A note is written from a dozen places (editor, API,
 * import, Git, assistant...) and one of them forgetting the preview would
 * leave a wrong card for good. Instead each preview carries a stamp of the
 * file it was made from, and is made again when the file no longer matches.
 * Losing the table costs one slower load, so backups leave it out
 * (backup_zip.php).
 *
 * Loadable on its own (no session, no config) so the test suite can pin it.
 */

/** Tables a backup does not carry: what they hold is made again on demand. */
const POZNOTE_CACHE_TABLES = ['note_previews'];

final class PoznoteCardPreviews
{
    /**
     * Seconds a file must have been left alone before its preview is kept. A
     * modification time counts whole seconds (two of them on some disks), so
     * a file changed again right after it was read could keep both its time
     * and its size, and the first preview would stay.
     */
    private const SETTLE_SECONDS = 3;

    private PDO $con;
    /** @var callable(int, string): array */
    private $build;
    /** @var callable(int, string): string */
    private $path;
    private string $codeStamp;
    /** @var array<int, array{0: string, 1: string}> stamp and JSON by note id */
    private array $stored = [];
    /** @var array<int, array{0: string, 1: string}> */
    private array $fresh = [];

    /**
     * @param callable(int, string): array  $build     the preview of a note, from its file
     * @param callable(int, string): string $path      the file of a note
     * @param string                        $codeStamp what changes when $build may answer otherwise
     */
    public function __construct(PDO $con, callable $build, callable $path, string $codeStamp)
    {
        $this->con = $con;
        $this->build = $build;
        $this->path = $path;
        $this->codeStamp = $codeStamp;
    }

    /**
     * Fetch what is kept for these notes, before asking for them one by one.
     *
     * @param list<int> $noteIds
     */
    public function load(array $noteIds): void
    {
        $this->stored = [];
        try {
            foreach (array_chunk($noteIds, 500) as $chunk) {
                $stmt = $this->con->prepare('SELECT note_id, stamp, preview FROM note_previews WHERE note_id IN ('
                    . implode(',', array_fill(0, count($chunk), '?')) . ')');
                $stmt->execute($chunk);
                while ($row = $stmt->fetch(PDO::FETCH_NUM)) {
                    $this->stored[(int)$row[0]] = [(string)$row[1], (string)$row[2]];
                }
            }
        } catch (PDOException $e) {
            // Without the cache the notes are read, as they always were
            error_log('card-previews: reading failed: ' . $e->getMessage());
        }
    }

    /** The preview of a note, read from its file only when the file changed. */
    public function get(int $noteId, string $type): array
    {
        // Before the file is read: written in between, it is made again next time
        $file = ($this->path)($noteId, $type);
        $stat = @stat($file);
        if ($stat === false) {
            return ($this->build)($noteId, $type);
        }

        $stamp = $this->codeStamp . '|' . $type . '|' . $stat['size'] . '|' . $stat['mtime'];
        if (isset($this->stored[$noteId]) && $this->stored[$noteId][0] === $stamp) {
            $preview = json_decode($this->stored[$noteId][1], true);
            if (is_array($preview)) {
                return $preview;
            }
        }

        $preview = ($this->build)($noteId, $type);
        if ($stat['mtime'] <= time() - self::SETTLE_SECONDS && is_readable($file)) {
            // A text JSON cannot carry (broken UTF-8) is not kept
            $json = json_encode($preview, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($json !== false) {
                $this->fresh[$noteId] = [$stamp, $json];
            }
        }
        return $preview;
    }

    /**
     * Keep the previews made since the last call. The page never waits for
     * it nor fails on it: when the database is busy or read-only (a read-only
     * workspace share), the next load makes them again.
     */
    public function save(): void
    {
        $fresh = $this->fresh;
        $this->fresh = [];
        if ($fresh === [] || $this->con->inTransaction()) {
            return;
        }
        $timeout = null;
        try {
            if ((int)$this->con->query('PRAGMA query_only')->fetchColumn() === 1) {
                return;
            }
            $timeout = (int)$this->con->query('PRAGMA busy_timeout')->fetchColumn();
            $this->con->exec('PRAGMA busy_timeout = 200');
            $this->con->beginTransaction();
            // A note deleted since the page read its list is left out, the
            // table refuses a preview without its note
            $stmt = $this->con->prepare('INSERT OR REPLACE INTO note_previews (note_id, stamp, preview)
                SELECT id, ?, ? FROM entries WHERE id = ?');
            foreach ($fresh as $noteId => [$stamp, $json]) {
                $stmt->execute([$stamp, $json, $noteId]);
            }
            $this->con->commit();
        } catch (PDOException $e) {
            if ($this->con->inTransaction()) {
                $this->con->rollBack();
            }
            error_log('card-previews: saving failed: ' . $e->getMessage());
        } finally {
            if ($timeout !== null) {
                $this->con->exec('PRAGMA busy_timeout = ' . $timeout);
            }
        }
    }
}

/**
 * What tells previews made by this code from those of another: the content of
 * the files that make them. Nothing to remember to bump when
 * buildNoteCardPreview() changes, and a release that leaves these files alone
 * keeps the previews (their dates change with every image).
 *
 * @param array<int, string>|null $files
 */
function poznoteCardPreviewCodeStamp(?array $files = null): string
{
    $files ??= [__FILE__, __DIR__ . '/checklists.php', __DIR__ . '/tasklists.php'];
    return substr(md5(implode('|', array_map(static fn($file) => (string)@md5_file($file), $files))), 0, 10);
}
