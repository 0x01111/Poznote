// Linked Note Selector for Poznote
// Allows selecting a note to create a linked reference to it

(function() {
    'use strict';

    // Use global translation function from globals.js - always call window.t dynamically
    const tr = function(key, vars, fallback) {
        if (typeof window.t === 'function') {
            return window.t(key, vars, fallback);
        }
        // Fallback: do basic variable substitution
        let str = fallback || key;
        if (vars && typeof vars === 'object') {
            for (const k in vars) {
                if (Object.prototype.hasOwnProperty.call(vars, k)) {
                    str = str.split('{{' + k + '}}').join(String(vars[k]));
                }
            }
        }
        return str;
    };


    /**
     * Open the folder selector modal for the linked note
     */
    async function openLinkedNoteFolderSelectorModal(noteId, noteHeading) {
        const modal = document.getElementById('linkedNoteFolderSelectorModal');
        const searchInput = document.getElementById('linkedNoteFolderSearch');

        if (!modal || !searchInput) {
            console.error('Folder selector modal elements not found');
            // Fallback to creating linked note without folder selection
            createLinkedNote(noteId, noteHeading, null);
            return;
        }

        // Store noteId and noteHeading for later use
        modal.dataset.noteId = noteId;
        modal.dataset.noteHeading = noteHeading;

        // Reset search input
        searchInput.value = '';

        // Load folders list
        loadLinkedFoldersList();

        // Show modal
        modal.style.display = 'flex';

        // Focus search input
        setTimeout(() => searchInput.focus(), 100);
    }

    /**
     * Load folders list for linked note folder selection
     */
    async function loadLinkedFoldersList(searchQuery = '') {
        const listContainer = document.getElementById('linkedFolderList');
        if (!listContainer) return;

        listContainer.innerHTML = '<div class="note-reference-loading"><i class="lucide lucide-loader-2 lucide-spin"></i> ' + tr('common.loading', {}, 'Loading...') + '</div>';

        try {
            const workspace = (typeof getSelectedWorkspace === 'function' ? getSelectedWorkspace() : '') || (typeof selectedWorkspace !== 'undefined' ? selectedWorkspace : '') || '';
            const response = await fetch(`/api/v1/notes?get_folders=1&workspace=${encodeURIComponent(workspace)}`);
            const data = await response.json();

            // Convert folders object to array (API returns object with JSON_FORCE_OBJECT)
            let foldersArray = [];
            if (data.folders) {
                if (Array.isArray(data.folders)) {
                    foldersArray = data.folders;
                } else {
                    foldersArray = Object.values(data.folders);
                }
            }

            // Filter by search query if provided
            if (searchQuery.trim()) {
                const query = searchQuery.toLowerCase().trim();
                foldersArray = foldersArray.filter(f => {
                    const name = (f.name || '').toLowerCase();
                    const path = (f.path || '').toLowerCase();
                    return name.includes(query) || path.includes(query);
                });
            }

            // Sort folders by full path so hierarchy stays readable
            foldersArray.sort((a, b) => (a.path || a.name || '').localeCompare(b.path || b.name || ''));

            // Render folders list
            listContainer.innerHTML = '';

            // Add root option first
            const rootItem = document.createElement('div');
            rootItem.className = 'note-reference-item';
            rootItem.setAttribute('data-folder-id', '');

            const rootIcon = document.createElement('i');
            rootIcon.className = 'lucide lucide-folder note-reference-icon';

            const rootName = document.createElement('span');
            rootName.className = 'note-reference-heading';
            rootName.textContent = tr('modals.linked_folder_selector.root', {}, 'Root (No folder)');

            rootItem.appendChild(rootIcon);
            rootItem.appendChild(rootName);

            rootItem.addEventListener('click', function() {
                const modal = document.getElementById('linkedNoteFolderSelectorModal');
                const noteId = modal.dataset.noteId;
                const noteHeading = modal.dataset.noteHeading;
                closeLinkedNoteFolderSelectorModal();
                createLinkedNote(noteId, noteHeading, null);
            });

            listContainer.appendChild(rootItem);

            // Add folder items
            foldersArray.forEach(folder => {
                const item = document.createElement('div');
                item.className = 'note-reference-item';
                item.setAttribute('data-folder-id', folder.id);

                const icon = document.createElement('i');
                icon.className = 'lucide lucide-folder note-reference-icon';

                const name = document.createElement('span');
                name.className = 'note-reference-heading';
                name.textContent = folder.path || folder.name;
                name.title = folder.path || folder.name;

                item.appendChild(icon);
                item.appendChild(name);

                item.addEventListener('click', function() {
                    const folderId = this.getAttribute('data-folder-id');
                    const modal = document.getElementById('linkedNoteFolderSelectorModal');
                    const noteId = modal.dataset.noteId;
                    const noteHeading = modal.dataset.noteHeading;
                    closeLinkedNoteFolderSelectorModal();
                    createLinkedNote(noteId, noteHeading, folderId);
                });

                listContainer.appendChild(item);
            });

            const visibleItems = listContainer.querySelectorAll('.note-reference-item');
            if (visibleItems.length > 4) {
                let visibleHeight = 0;
                for (let index = 0; index < 4; index++) {
                    visibleHeight += visibleItems[index].offsetHeight;
                }
                listContainer.style.height = visibleHeight + 'px';
                listContainer.style.maxHeight = visibleHeight + 'px';
                listContainer.style.overflowY = 'scroll';
                listContainer.style.scrollbarGutter = 'stable';
            } else {
                listContainer.style.height = '';
                listContainer.style.maxHeight = '';
                listContainer.style.overflowY = '';
                listContainer.style.scrollbarGutter = '';
            }

        } catch (error) {
            console.error('Error loading folders:', error);
            listContainer.innerHTML = '<div class="note-reference-error">' + tr('ui.alerts.network_error', {}, 'Network error') + '</div>';
        }
    }

    /**
     * Close the folder selector modal
     */
    function closeLinkedNoteFolderSelectorModal() {
        const modal = document.getElementById('linkedNoteFolderSelectorModal');
        if (modal) {
            modal.style.display = 'none';
            delete modal.dataset.noteId;
            delete modal.dataset.noteHeading;
        }
    }

    /**
     * Create a linked note to the selected note
     */
    async function createLinkedNote(noteId, noteHeading, folderId = null) {
        try {
            if (typeof window.showNoteCreationLoading === 'function') {
                window.showNoteCreationLoading();
            }

            // Get current workspace
            const workspace = (typeof getSelectedWorkspace === 'function' ? getSelectedWorkspace() : '') || (typeof selectedWorkspace !== 'undefined' ? selectedWorkspace : '') || '';
            
            // Ensure noteHeading has a valid value
            const validHeading = noteHeading && noteHeading.trim() ? noteHeading.trim() : tr('index.note.untitled', {}, 'Untitled');
            
            // Create request data
            const requestData = {
                type: 'linked',
                linked_note_id: noteId,
                heading: tr('modals.create.linked.default_heading', { note: validHeading }, 'Link to {{note}}'),
                workspace: workspace
            };
            
            // Add folder if specified
            if (folderId) {
                requestData.folder_id = folderId;
            }
            
            // Call the backend to create linked note
            const response = await fetch('/api/v1/notes', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify(requestData)
            });
            
            const data = await window.readApiJson(response);
            
            if (data.success && data.note && data.note.id) {
                if (typeof window.rememberFolderStatesForCreatedNote === 'function') {
                    window.rememberFolderStatesForCreatedNote(data.note.folder_id || folderId);
                }

                // Success - open the linked note immediately.
                // `note` triggers backend linked-note resolution, while `select_linked_note`
                // keeps the shortcut highlighted in the sidebar.
                let url = 'index.php?workspace=' + encodeURIComponent(workspace) + '&note=' + encodeURIComponent(data.note.id) + '&select_linked_note=' + encodeURIComponent(data.note.id);
                
                // Add expand_folder parameter to force folder expansion on load
                if (data.note.folder_id) {
                    url += '&expand_folder=' + encodeURIComponent(data.note.folder_id);
                }
                
                // Reload the page to show the new note
                window.location.href = url;
            } else {
                // Error
                if (typeof window.hideNoteCreationLoading === 'function') {
                    window.hideNoteCreationLoading();
                }
                const errorMsg = window.apiErrorMessage(data, tr('modals.create.linked.error', {}, 'Error creating shortcut'));
                if (typeof showNotificationPopup === 'function') {
                    showNotificationPopup(errorMsg, 'error');
                }
            }
        } catch (error) {
            console.error('Error creating linked note:', error);
            if (typeof window.hideNoteCreationLoading === 'function') {
                window.hideNoteCreationLoading();
            }
            if (typeof showNotificationPopup === 'function') {
                showNotificationPopup(window.apiErrorMessage(error, tr('modals.create.linked.error', {}, 'Error creating shortcut')), 'error');
            }
        }
    }

    // Search input handlers
    document.addEventListener('DOMContentLoaded', function() {
        // Folder search input handler
        const folderSearchInput = document.getElementById('linkedNoteFolderSearch');
        if (folderSearchInput) {
            let searchTimeout;
            folderSearchInput.addEventListener('input', function() {
                clearTimeout(searchTimeout);
                searchTimeout = setTimeout(() => {
                    loadLinkedFoldersList(this.value);
                }, 300);
            });
        }
    });

    window.openLinkedNoteFolderSelectorModal = openLinkedNoteFolderSelectorModal;
    window.closeLinkedNoteFolderSelectorModal = closeLinkedNoteFolderSelectorModal;
    
    /**
     * Create a linked note from the current note
     * This creates a new note that links to the currently open note
     */
    window.createLinkedNoteFromCurrent = async function() {
        try {
            // Get the currently selected note ID
            const selectedNote = document.querySelector('.notecard');
            if (!selectedNote) {
                if (typeof showNotificationPopup === 'function') {
                    showNotificationPopup(tr('folders.move_note.select_note_first', {}, 'Please select a note first'), 'error');
                }
                return;
            }

            const noteId = selectedNote.id.replace('note', '');
            if (!noteId) {
                if (typeof showNotificationPopup === 'function') {
                    showNotificationPopup(tr('folders.move_note.select_note_first', {}, 'Please select a note first'), 'error');
                }
                return;
            }

            // Get the note title from the input field
            const noteTitleInput = document.getElementById('inp' + noteId);
            const noteHeading = noteTitleInput ? (noteTitleInput.value || noteTitleInput.placeholder || tr('index.note.new_note', {}, 'New note')) : tr('index.note.new_note', {}, 'New note');

            // Open folder selector modal for this note
            openLinkedNoteFolderSelectorModal(noteId, noteHeading);

        } catch (error) {
            console.error('Error creating linked note from current:', error);
            if (typeof showNotificationPopup === 'function') {
                showNotificationPopup(window.apiErrorMessage(error, tr('modals.create.linked.error', {}, 'Error creating shortcut')), 'error');
            }
        }
    };

})();
