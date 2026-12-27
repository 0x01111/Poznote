// JavaScript for backup export page

document.addEventListener('DOMContentLoaded', function () {
    // Attach structured export button listener
    var structuredExportBtn = document.getElementById('structuredExportBtn');
    if (structuredExportBtn) {
        structuredExportBtn.addEventListener('click', function () {
            if (typeof startStructuredExport === 'function') {
                startStructuredExport();
            }
        });
    }

    // Attach attachments export button listener
    var attachmentsExportBtn = document.getElementById('attachmentsExportBtn');
    if (attachmentsExportBtn) {
        attachmentsExportBtn.addEventListener('click', function () {
            if (typeof startAttachmentsDownload === 'function') {
                startAttachmentsDownload();
            }
        });
    }
});
