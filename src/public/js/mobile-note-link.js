// A note, or the Kanban board of a folder, opened from another page on a phone.
//
// On a phone index.php shows the notes list first, the note or the board behind
// it: only scroll=1 slides to it (js/index-events.js, checkAndScrollToNote()
// takes it out of the URL at once). A page load does not say whether
// someone just asked for the note, so the page they come from does: tapping a
// note on the dashboard, in the tasks, the diary, the shares... asks to see it.
//
// Links are covered here once for every page with the icon rail (loaded by
// icon_sidebar.php), so a new page has nothing to add. A page that navigates
// from its own code passes its URL through window.poznoteOpenedUrl().
(function () {
    'use strict';

    var PHONE_MAX_WIDTH = 800;

    function namesNoteOrFolder(url) {
        try {
            var parsed = new URL(url, window.location.href);
            return parsed.origin === window.location.origin
                && parsed.pathname.endsWith('/index.php')
                && /^\d+$/.test(parsed.searchParams.get('note') || parsed.searchParams.get('kanban') || '');
        } catch (e) {
            return false;
        }
    }

    // The URL to open a note or a board someone asked for. Any other URL comes back as it
    // is. The width is read at each call: the phone may have been turned since
    // the page was loaded.
    window.poznoteOpenedUrl = function (url) {
        url = String(url || '');
        if (!namesNoteOrFolder(url)) return url;

        var hashAt = url.indexOf('#');
        var hash = hashAt === -1 ? '' : url.slice(hashAt);
        var base = (hashAt === -1 ? url : url.slice(0, hashAt)).replace(/&scroll=1(?=&|$)/g, '');
        return base + (window.innerWidth <= PHONE_MAX_WIDTH ? '&scroll=1' : '') + hash;
    };

    // Capture: before the handlers of the page, which may read the address
    document.addEventListener('click', function (event) {
        var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
        // index.php opens its notes in place, and the Home link of the rail
        // goes back to the list
        if (!link || link.id === 'iconSidebarHomeBtn' || document.getElementById('right_col')) return;

        var href = link.getAttribute('href');
        var opened = window.poznoteOpenedUrl(href);
        if (opened !== href) link.setAttribute('href', opened);
    }, true);
})();
