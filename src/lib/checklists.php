<?php
/**
 * Card previews and the checklist items pulled out of a note's body.
 *
 * Extracted from functions.php. Loaded through it, so no caller changed.
 */

require_once __DIR__ . '/tasklists.php';

/**
 * Whitespace of a note's plain text as a card shows it: runs of spaces
 * collapsed, single line breaks kept. Views that want the breaks render the
 * excerpt with white-space: pre-line (diary), others show spaces.
 */
function collapseNoteCardWhitespace($text) {
    $text = preg_replace('/[^\S\n]+/u', ' ', $text);
    $text = preg_replace('/ ?\n ?/u', "\n", $text);
    $text = preg_replace('/\n{2,}/u', "\n", $text);
    return trim((string)$text);
}

/** HTML tags a card leaves out of a Markdown note's text. Anything else between "<" and ">" is text. */
const POZNOTE_CARD_HTML_TAGS = 'a|abbr|audio|b|big|blockquote|br|center|cite|code|col|colgroup|dd|del|details|dfn|div|dl|dt|em|figcaption'
    . '|figure|font|h[1-6]|hr|i|iframe|img|ins|kbd|label|li|mark|ol|p|pre|q|s|samp|section|small|source|span|strike|strong|sub|summary'
    . '|sup|table|tbody|td|tfoot|th|thead|tr|tt|u|ul|var|video|wbr';

/**
 * Characters of a Markdown source kept from being read as markup: each one
 * becomes \x04<hex>, turned back once the markup is gone (buildNoteCardPreview).
 */
function holdNoteCardMarkup(string $text, string $characters = '\\\\<>&*_~=`\[\]!#|^+\-'): string {
    return (string)preg_replace_callback('/[' . $characters . ']/', static fn($m) => "\x04" . bin2hex($m[0]), $text);
}

/**
 * The text of a Markdown note without its syntax, line by line, for a card.
 *
 * Each step keeps the text it had when PCRE gives up (a huge note): a card
 * with some syntax left is better than an empty one. A heading line starts
 * with \x01<level>, held characters are \x04<hex> and, with $withLinks, each
 * link's text sits between \x02 and \x03, its target added to $links.
 *
 * @param array<int, string> $links
 */
function noteCardMarkdownText(string $raw, bool $withLinks, array &$links): string {
    $text = str_replace(["\x01", "\x04", "\r\n", "\r"], ['', '', "\n", "\n"], $raw);
    $replace = static function (string $pattern, $with) use (&$text): void {
        $text = (is_string($with) ? preg_replace($pattern, $with, $text) : preg_replace_callback($pattern, $with, $text)) ?? $text;
    };

    // Code is shown as it was typed. A block without a language (or "code",
    // "normal") may be formatted, as in the note: only its other characters
    // are held, save those of the colour and underline tags.
    $replace('/^((?:[ \t]*>)*)([ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?)```([^`\n]*)\n(.*?)^(?:[ \t]*>)*[ \t]*```[ \t]*$/ms', static function ($m) {
        $code = $m[1] === '' ? $m[4] : (string)preg_replace('/^(?:[ \t]*>)+ ?/m', '', $m[4]);
        if (!in_array(strtolower(trim($m[3])), ['', 'code', 'normal'], true)) {
            return $m[2] . "\n" . holdNoteCardMarkup($code);
        }
        return $m[2] . "\n" . preg_replace_callback('/<\/?(?:span|u)\b[^<>\n]*>|[^<]+|</', static function ($part) {
            return $part[0][0] === '<' && isset($part[0][1]) ? $part[0] : holdNoteCardMarkup($part[0], '\\\\<>&`\[\]!#|^+\-');
        }, $code);
    });
    $replace('/(?<![`\\\\])(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/', static fn($m) => holdNoteCardMarkup($m[2]));

    // An escaped character ("\-", "\*") is shown alone
    $replace('/\\\\([!-\/:-@\[-`{-~])/', static fn($m) => "\x04" . bin2hex($m[1]));

    // Addresses: "_", "*" or "~" inside one is not emphasis
    $replace('/<((?:https?:\/\/|mailto:)[^\s<>]+)>/i', '$1');
    $replace('/\bhttps?:\/\/[^\s<>]*[^\s<>*_~=]/i', static fn($m) => holdNoteCardMarkup($m[0], '*_~=^'));

    // Quotes, and the "[!NOTE]" that makes one a callout (its title stays)
    $replace('/^(?:[ \t]*>)+[ \t]*(?:\[![a-z][\w-]*\][+-]?[ \t]*)?/im', '');

    // Lines that are drawn, not read: rules, and the one under a table header
    $replace('/^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/m', '');
    $replace('/^[ \t]*(?=[^\n]*\|)\|?(?:[ \t]*:?-+:?[ \t]*(?:\||$))+[ \t]*$/m', '');

    // Block references: " ^id" at the end of a line, or alone on it. Not on a
    // heading nor a table row (POZNOTE_MARKDOWN_BLOCK_ID_END).
    $replace('/^(?! {0,3}#{1,6}[ \t])(?![ \t]*\|)(.*?)(?:^|[ \t]+)\^(?=[0-9-]*[a-z])[a-z0-9-]{1,64}[ \t]*$/im', '$1');

    // A heading line keeps its level as \x01<level> until the excerpt is
    // cut, see 'headings' in buildNoteCardPreview().
    $replace('/^ {0,3}(#{1,6})[^\S\n]+(?=\S)/m', static fn($m) => "\x01" . strlen($m[1]));
    $replace('/^ {0,3}#{1,6}[^\S\n]*$/m', '');

    // Checkboxes, and one mark for all bullets
    $replace('/^([ \t]*)(?:[-*+]|\w{1,6}[.)])[ \t]+\[([ x])\][ \t]+/im', static fn($m) => $m[1] . ($m[2] === ' ' ? '☐ ' : '☑ '));
    $replace('/^([ \t]*)[*+][ \t]+/m', '$1- ');

    // Images, then links. Pairs of brackets are allowed in the text, pairs of
    // parentheses in the address ("https://en.wikipedia.org/wiki/Foo_(bar)").
    $linkText = '[^\[\]]*+(?:\[[^\[\]]*+\](?!\()[^\[\]]*+)*+';
    $address = '(?:[^()\n]++|\([^()\n]*+\))*+';
    $replace("/!\[$linkText\]\($address\)(?:\{[^{}\\n]*\})?/", ' ');
    $replace("/\[($linkText)\]\(($address)\)/", static function ($m) use ($withLinks, &$links) {
        if (!$withLinks) return $m[1];
        // [text](<url> "title"): the target is the first word
        $parts = preg_split('/\s+/', trim($m[2]));
        $links[] = releaseNoteCardMarkup(trim((string)($parts[0] ?? ''), '<>'));
        return "\x02" . $m[1] . "\x03";
    });
    // [[Title]], [[Title|shown]], ![[Title#Section]]
    $replace('/!?\[\[([^\[\]|\n]+)(?:\|([^\[\]\n]+))?\]\]/', static function ($m) {
        if (isset($m[2])) return $m[2];
        $parts = explode('#', $m[1], 2);
        return trim($parts[0]) . (isset($parts[1]) && ($parts[1][0] ?? '^') !== '^' ? ' › ' . trim($parts[1]) : '');
    });

    // HTML of the note. A tag is a known name with well-formed attributes,
    // so "a <b" or "<your-url>" stay.
    $replace('/<!--.*?-->/s', '');
    $replace('/<br\s*\/?>/i', "\n");
    $replace('/<\/?(?:' . POZNOTE_CARD_HTML_TAGS . ')(?:\s++[a-z_:@][\w:.@-]*+(?:\s*+=\s*+(?:"[^"]*+"|\'[^\']*+\'|[^\s"\'=<>`]++))?+)*+\s*+\/?>/i', '');

    // Emphasis, within a paragraph. The marks go, nothing takes their place.
    if (strpbrk($text, '*_~=') !== false) {
        $paragraphs = preg_split('/\n(?=[ \t]*\n)/', $text) ?: [$text];
        foreach ($paragraphs as &$paragraph) {
            foreach (['\*\*\*', '\*\*', '(?<!\*)\*(?!\*)', '~~', '=='] as $mark) {
                $paragraph = preg_replace("/$mark(?=[^\s=])(.*?)(?<=\S)$mark/s", '$1', $paragraph) ?? $paragraph;
            }
            foreach (['___', '__', '_'] as $mark) {
                $paragraph = preg_replace("/(?<![A-Za-z0-9_])$mark(?=\S)(.*?)(?<=\S)$mark(?![A-Za-z0-9_])/s", '$1', $paragraph) ?? $paragraph;
            }
        }
        unset($paragraph);
        $text = implode("\n", $paragraphs);
    }
    return $text;
}

/** The characters held by holdNoteCardMarkup(), back as they were. */
function releaseNoteCardMarkup(string $text): string {
    return preg_replace_callback('/\x04([0-9a-f]{2})/', static fn($m) => (string)hex2bin($m[1]), $text) ?? $text;
}

/**
 * Build a short plain-text excerpt (or task preview) for a note card.
 * Shared by the dashboard and diary board views.
 *
 * $withSearch = false leaves 'search' (the note's whole text, for a filter
 * running in the page) empty. The excerpt is then worked out from the head of
 * the note alone: collapsing the whitespace of every note in full was most of
 * the dashboard's response time on a large workspace.
 *
 * 'headings' gives, for a markdown note, the heading level (1-6, 0 for plain
 * text) of each line of 'text', so a card can tint its heading lines like the
 * note does ("Colored markdown"); null when the excerpt holds no heading.
 *
 * $withLinks = true keeps the note's links for a card that renders them
 * (Kanban, #1672): the text of each link sits between \x02 and \x03 in
 * 'text', and 'links' gives their targets in the same order. A link cut by
 * the excerpt may lose its \x03.
 * @return array{text: string, tasks: ?array, search: string, image: ?string, headings?: ?array<int, int>, links?: array<int, string>}
 */
function buildNoteCardPreview($noteId, $type, $withSearch = true, $withLinks = false) {
    $excerptLength = 220;
    $file = getEntryFilename($noteId, $type);
    if (!is_readable($file)) {
        return ['text' => '', 'tasks' => null, 'search' => '', 'image' => null];
    }

    $raw = @file_get_contents($file);
    if ($raw === false || $raw === '') {
        return ['text' => '', 'tasks' => null, 'search' => '', 'image' => null];
    }

    // Targets of the links kept by $withLinks, in the order of their marks
    $links = [];
    if ($withLinks) {
        $raw = str_replace(["\x02", "\x03"], '', $raw);
    }

    if ($type === 'tasklist') {
        $json = normalizeTasklistJsonContent($raw);
        $items = json_decode($json !== '' ? $json : $raw, true);
        $tasks = [];
        $taskSearch = [];
        if (is_array($items)) {
            foreach ($items as $item) {
                if (!is_array($item)) continue;
                $label = trim((string)($item['text'] ?? ''));
                if ($label === '') continue;
                $taskSearch[] = $label;
                // Subtasks are searchable, the card itself lists tasks only
                foreach (getTasklistSubtasks($item) as $subtask) {
                    $taskSearch[] = $subtask['text'];
                }
                if (count($tasks) < 10) {
                    $tasks[] = ['text' => $label, 'done' => !empty($item['completed'])];
                }
            }
        }
        return ['text' => '', 'tasks' => $tasks, 'search' => implode(' ', $taskSearch), 'image' => null];
    }

    // First image of the note, shown as a card thumbnail. Only attachment
    // URLs, http(s) sources and small data URIs are kept (a multi-MB base64
    // image would bloat the page's embedded JSON).
    $image = null;
    if ($type === 'markdown') {
        if (preg_match('/!\[[^\]]*\]\(\s*([^)\s]+)/', $raw, $im)) {
            $image = $im[1];
        }
    } else {
        if (preg_match('/<img[^>]+src=["\']([^"\']+)["\']/i', $raw, $im)) {
            $image = html_entity_decode($im[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
    }
    if ($image !== null) {
        $isSmallDataUri = stripos($image, 'data:image/') === 0 && strlen($image) < 65536;
        if (!$isSmallDataUri && !preg_match('#^(/?api/v1/notes/\d+/attachments/|https?://|attachments/)#i', $image)) {
            $image = null;
        }
    }

    if ($type === 'markdown') {
        $text = noteCardMarkdownText($raw, $withLinks, $links);
    } else {
        // Other notes: turn line-breaking tags into newlines before stripping
        // so the excerpt keeps the note's line structure.
        $text = $raw;
        if ($withLinks) {
            $marked = preg_replace_callback('/<a\b([^>]*)>(.*?)<\/a>/is', function ($m) use (&$links) {
                $href = '';
                if (preg_match('/\bdata-note-id\s*=\s*["\']?(\d+)/i', $m[1], $hm)) {
                    $href = 'index.php?note=' . $hm[1];
                } elseif (preg_match('/\bhref\s*=\s*(?:"([^"]*)"|\'([^\']*)\')/i', $m[1], $hm)) {
                    $href = html_entity_decode($hm[1] !== '' ? $hm[1] : ($hm[2] ?? ''), ENT_QUOTES | ENT_HTML5, 'UTF-8');
                }
                $links[] = $href;
                return "\x02" . $m[2] . "\x03";
            }, $text);
            // A PCRE failure (huge note) leaves the links out, not the text
            if ($marked === null) {
                $links = [];
            } else {
                $text = $marked;
            }
        }
        $text = preg_replace('/<br\s*\/?>/i', "\n", $text);
        $text = preg_replace('/<\/?(p|div|li|h[1-6]|tr|blockquote|pre|ul|ol|table)(\s[^>]*)?>/i', "\n", $text);
    }

    // A Markdown note had its own tags removed above: strip_tags() takes any
    // "<" for one and drops what follows ("I <3 you", "<your-url>")
    if ($type !== 'markdown') {
        $text = strip_tags($text);
    }
    $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $text = str_replace("\r", '', $text);
    if ($type === 'markdown') {
        $text = releaseNoteCardMarkup($text);
    }
    if ($withSearch) {
        $text = collapseNoteCardWhitespace($text);
    } else {
        // Collapsing only ever shortens, and what it does to the head of the
        // text does not depend on what follows: a head already longer than
        // the excerpt once collapsed gives the same excerpt as the whole
        // note. Otherwise (a note opening on a long run of blank lines) the
        // head is widened until it is, or until it is the whole note.
        $length = strlen($text);
        $window = 2048;
        do {
            $head = $window < $length ? mb_strcut($text, 0, $window, 'UTF-8') : $text;
            $collapsed = collapseNoteCardWhitespace($head);
            $window *= 4;
        } while (strlen($head) < $length && mb_strlen($collapsed, 'UTF-8') <= $excerptLength);
        $text = $collapsed;
    }

    // Heading marks out of the text, their levels kept line by line. A
    // heading left empty by the stripping above (an image alone) goes with
    // its line, as the collapsing would have removed it.
    $lineLevels = [];
    if (strpos($text, "\x01") !== false) {
        $lines = [];
        foreach (explode("\n", $text) as $line) {
            $level = 0;
            if (preg_match('/^\x01([1-6])/', $line, $m)) {
                $level = (int)$m[1];
            }
            $line = trim(preg_replace('/\x01[1-6]?/', '', $line));
            if ($line === '') continue;
            $lines[] = $line;
            $lineLevels[] = $level;
        }
        $text = implode("\n", $lines);
    }

    $previewText = $text;
    if ($previewText !== '' && mb_strlen($previewText, 'UTF-8') > $excerptLength) {
        $previewText = rtrim(mb_substr($previewText, 0, $excerptLength, 'UTF-8')) . '…';
    }

    $headings = array_slice($lineLevels, 0, substr_count($previewText, "\n") + 1);
    if (array_sum($headings) === 0) {
        $headings = null;
    }

    $search = $withSearch ? preg_replace('/\s+/u', ' ', $text) : '';
    $preview = ['text' => $previewText, 'tasks' => null, 'search' => $search, 'image' => $image, 'headings' => $headings];
    if ($withLinks) {
        $preview['links'] = $links;
    }
    return $preview;
}

/**
 * Checklist items of a note (its Markdown checkboxes), in document order,
 * as the global tasks page lists them next to the tasklist notes.
 *
 * Each item is ['index' => int, 'text' => string, 'completed' => bool]. The
 * index is what the client uses to toggle the item back in the note source,
 * so it must be computed the same way on both sides: the 0-based line number
 * of the "- [ ] text" line of a Markdown note.
 * Items with an empty label are skipped but still consume an index.
 *
 * @return array<int, array{index:int, text:string, completed:bool}>
 */
function extractNoteChecklistItems(string $content, string $type): array {
    if ($type === 'markdown') {
        return extractMarkdownChecklistItems($content);
    }
    return [];
}

/**
 * Task list items of a markdown note (see extractNoteChecklistItems): every
 * "- [ ] text" / "- [x] text" line outside fenced code blocks, matched with
 * the same pattern as markdown_parser.php. The index is the line number in
 * the "\n"-split source, which is how the client addresses the line again.
 */
function extractMarkdownChecklistItems(string $markdown): array {
    if ($markdown === '' || (strpos($markdown, '[ ]') === false && stripos($markdown, '[x]') === false)) {
        return [];
    }

    $items = [];
    $inFence = false;
    $lines = explode("\n", $markdown);
    foreach ($lines as $lineNumber => $rawLine) {
        $line = rtrim($rawLine, "\r");
        if (preg_match('/^\s*(```|~~~)/', $line)) {
            $inFence = !$inFence;
            continue;
        }
        if ($inFence) {
            continue;
        }
        if (!preg_match('/^(\s*)[\*\-\+]\s+\[([ xX])\]\s+(.+)$/', $line, $m)) {
            continue;
        }
        // Plain-text label: links keep their text, emphasis/code markers go
        $text = preg_replace('/!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/', '$1', $m[3]);
        $text = str_replace(['**', '__', '~~', '`'], '', (string)$text);
        $text = trim((string)preg_replace('/\s+/u', ' ', $text));
        if ($text === '') {
            continue;
        }
        $items[] = [
            'index'     => (int)$lineNumber,
            'text'      => $text,
            'completed' => strtolower($m[2]) === 'x',
        ];
    }

    return $items;
}
