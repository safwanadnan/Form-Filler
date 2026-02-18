// ============================
// AUTO FORM FILLER - POPUP.JS
// ============================

document.addEventListener('DOMContentLoaded', () => {
    // --- Element References ---
    const fillAllBtn = document.getElementById('fill-all-btn');
    const scanBtn = document.getElementById('scan-btn');
    const searchInput = document.getElementById('search-input');
    const addNewBtn = document.getElementById('add-new-btn');
    const fieldsList = document.getElementById('fields-list');
    const profileSelect = document.getElementById('profile-select');
    const addProfileBtn = document.getElementById('add-profile-btn');
    const importBtn = document.getElementById('import-btn');
    const exportBtn = document.getElementById('export-btn');
    const clearAllBtn = document.getElementById('clear-all-btn');
    const fileImport = document.getElementById('file-import');
    const modalOverlay = document.getElementById('modal-overlay');
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const modalClose = document.getElementById('modal-close');
    const modalCancel = document.getElementById('modal-cancel');
    const modalConfirm = document.getElementById('modal-confirm');

    let currentProfile = 'default';
    let modalCallback = null;

    // --- Tab Switching ---
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            document.querySelector(`[data-panel="${btn.dataset.tab}"]`).classList.add('active');
        });
    });

    // --- Settings Toggles ---
    document.querySelectorAll('.toggle').forEach(toggle => {
        toggle.addEventListener('click', () => {
            toggle.classList.toggle('active');
            const setting = toggle.dataset.setting;
            chrome.storage.local.get(['settings'], (result) => {
                const settings = result.settings || {};
                settings[setting] = toggle.classList.contains('active');
                chrome.storage.local.set({ settings });
            });
        });
    });

    // Load settings
    chrome.storage.local.get(['settings'], (result) => {
        const settings = result.settings || { autoDetect: true, overwrite: false, notifications: true };
        document.querySelectorAll('.toggle').forEach(toggle => {
            const key = toggle.dataset.setting;
            if (settings[key]) {
                toggle.classList.add('active');
            } else {
                toggle.classList.remove('active');
            }
        });
    });

    // --- Load Data ---
    loadProfiles();
    loadFields();

    // --- Event Listeners ---

    // Fill All
    fillAllBtn.addEventListener('click', () => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]) {
                chrome.tabs.sendMessage(tabs[0].id, { action: 'trigger_fill_all', profile: currentProfile });
            }
        });
    });

    // Scan Page
    scanBtn.addEventListener('click', () => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]) {
                chrome.tabs.sendMessage(tabs[0].id, { action: 'scan_fields' }, (response) => {
                    if (response && response.fields) {
                        const count = response.fields.length;
                        scanBtn.innerHTML = `✅ ${count} found`;
                        setTimeout(() => { scanBtn.innerHTML = '🔍 Scan'; }, 2000);
                    }
                });
            }
        });
    });

    // Search
    searchInput.addEventListener('input', (e) => {
        loadFields(e.target.value);
    });

    // Add New Field
    addNewBtn.addEventListener('click', () => {
        openModal('Add New Field', `
            <label>Field Name</label>
            <input type="text" id="modal-field-name" placeholder="e.g., firstname, email, bio">
            <label>Value</label>
            <textarea id="modal-field-value" placeholder="Enter your response..."></textarea>
        `, () => {
            const name = document.getElementById('modal-field-name').value.trim().toLowerCase();
            const value = document.getElementById('modal-field-value').value.trim();
            if (name && value) {
                saveField(name, value);
                closeModal();
            }
        });
    });

    // Profile Selector
    profileSelect.addEventListener('change', (e) => {
        currentProfile = e.target.value;
        loadFields();
    });

    // Add Profile
    addProfileBtn.addEventListener('click', () => {
        openModal('New Profile', `
            <label>Profile Name</label>
            <input type="text" id="modal-profile-name" placeholder="e.g., Software Engineer, Freelancer">
        `, () => {
            const name = document.getElementById('modal-profile-name').value.trim();
            if (name) {
                addProfile(name);
                closeModal();
            }
        });
    });

    // Export
    exportBtn.addEventListener('click', exportData);
    document.getElementById('setting-export').addEventListener('click', exportData);

    // Import
    importBtn.addEventListener('click', () => fileImport.click());
    document.getElementById('setting-import').addEventListener('click', () => fileImport.click());
    fileImport.addEventListener('change', importData);

    // Clear All
    clearAllBtn.addEventListener('click', () => {
        openModal('⚠️ Clear All Data?', `
            <p style="color: #ef4444; font-size: 13px;">This will permanently delete all saved fields and profiles. This action cannot be undone.</p>
        `, () => {
            chrome.storage.local.set({ profiles: { default: {} }, currentProfile: 'default' }, () => {
                currentProfile = 'default';
                loadProfiles();
                loadFields();
                closeModal();
            });
        });
    });

    // Modal Controls
    modalClose.addEventListener('click', closeModal);
    modalCancel.addEventListener('click', closeModal);
    modalConfirm.addEventListener('click', () => {
        if (modalCallback) modalCallback();
    });
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) closeModal();
    });

    // ========================
    // CORE FUNCTIONS
    // ========================

    function loadProfiles() {
        chrome.storage.local.get(['profiles'], (result) => {
            const profiles = result.profiles || { default: {} };
            profileSelect.innerHTML = '';
            const profileNames = Object.keys(profiles);

            profileNames.forEach(name => {
                const opt = document.createElement('option');
                opt.value = name;
                opt.textContent = name.charAt(0).toUpperCase() + name.slice(1);
                if (name === currentProfile) opt.selected = true;
                profileSelect.appendChild(opt);
            });

            document.getElementById('stat-profiles').textContent = profileNames.length;
        });
    }

    function addProfile(name) {
        const key = name.toLowerCase().replace(/\s+/g, '_');
        chrome.storage.local.get(['profiles'], (result) => {
            const profiles = result.profiles || { default: {} };
            if (!profiles[key]) {
                profiles[key] = {};
            }
            chrome.storage.local.set({ profiles }, () => {
                currentProfile = key;
                loadProfiles();
                loadFields();
            });
        });
    }

    function loadFields(filter = '') {
        chrome.storage.local.get(['profiles'], (result) => {
            const profiles = result.profiles || { default: {} };
            const fields = profiles[currentProfile] || {};

            const keys = Object.keys(fields).filter(k => k.includes(filter.toLowerCase()));

            // Stats
            let totalValues = 0;
            keys.forEach(k => { totalValues += fields[k].length; });
            document.getElementById('stat-fields').textContent = keys.length;
            document.getElementById('stat-values').textContent = totalValues;
            document.getElementById('field-count').textContent = keys.length;

            fieldsList.innerHTML = '';

            if (keys.length === 0) {
                fieldsList.innerHTML = `
                    <div class="empty-state">
                        <div class="empty-state-icon">${filter ? '🔍' : '📝'}</div>
                        <p>${filter ? 'No matches found' : 'No saved fields yet'}</p>
                        <p class="sub">${filter ? 'Try a different search term.' : 'Visit a form and save responses, or add one manually.'}</p>
                    </div>
                `;
                return;
            }

            keys.sort().forEach(key => {
                const values = fields[key];
                const card = createFieldCard(key, values);
                fieldsList.appendChild(card);
            });
        });
    }

    function createFieldCard(key, values) {
        const card = document.createElement('div');
        card.className = 'field-card';

        const icon = getFieldIcon(key);

        card.innerHTML = `
            <div class="field-card-header">
                <div class="field-icon">${icon}</div>
                <div class="field-info">
                    <div class="field-name">${key}</div>
                    <div class="field-meta">
                        <span class="field-count">${values.length} value${values.length !== 1 ? 's' : ''}</span>
                    </div>
                </div>
                <span class="chevron">▶</span>
            </div>
            <div class="field-card-body"></div>
        `;

        // Toggle expand
        const header = card.querySelector('.field-card-header');
        header.addEventListener('click', () => {
            card.classList.toggle('expanded');
        });

        // Populate body
        const body = card.querySelector('.field-card-body');
        values.forEach((val, idx) => {
            const item = createValueItem(key, val, idx);
            body.appendChild(item);
        });

        // Add value button
        const addBtn = document.createElement('button');
        addBtn.className = 'add-value-btn';
        addBtn.textContent = '+ Add another value';
        addBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            openModal(`Add Value for "${key}"`, `
                <label>New Value</label>
                <textarea id="modal-new-value" placeholder="Enter value..."></textarea>
            `, () => {
                const val = document.getElementById('modal-new-value').value.trim();
                if (val) {
                    saveField(key, val);
                    closeModal();
                }
            });
        });
        body.appendChild(addBtn);

        // Delete entire field button
        const deleteFieldBtn = document.createElement('button');
        deleteFieldBtn.className = 'add-value-btn';
        deleteFieldBtn.style.borderColor = 'rgba(239,68,68,0.3)';
        deleteFieldBtn.style.color = '#ef4444';
        deleteFieldBtn.textContent = '🗑️ Delete entire field';
        deleteFieldBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            deleteField(key);
        });
        body.appendChild(deleteFieldBtn);

        return card;
    }

    function createValueItem(key, value, index) {
        const item = document.createElement('div');
        item.className = 'value-item';

        const displayVal = value.length > 80 ? value.substring(0, 80) + '...' : value;

        item.innerHTML = `
            <div class="value-text" title="${escapeHtml(value)}">${escapeHtml(displayVal)}</div>
            <div class="value-actions">
                <button class="value-action-btn copy" title="Copy">📋</button>
                <button class="value-action-btn edit" title="Edit">✏️</button>
                <button class="value-action-btn delete" title="Delete">✕</button>
            </div>
        `;

        // Copy
        item.querySelector('.copy').addEventListener('click', (e) => {
            e.stopPropagation();
            navigator.clipboard.writeText(value);
            const btn = e.currentTarget;
            btn.textContent = '✅';
            setTimeout(() => { btn.textContent = '📋'; }, 1000);
        });

        // Edit
        item.querySelector('.edit').addEventListener('click', (e) => {
            e.stopPropagation();
            openModal(`Edit Value`, `
                <label>Value</label>
                <textarea id="modal-edit-value">${escapeHtml(value)}</textarea>
            `, () => {
                const newVal = document.getElementById('modal-edit-value').value.trim();
                if (newVal) {
                    editFieldValue(key, index, newVal);
                    closeModal();
                }
            });
        });

        // Delete
        item.querySelector('.delete').addEventListener('click', (e) => {
            e.stopPropagation();
            deleteFieldValue(key, index);
        });

        return item;
    }

    function saveField(key, value) {
        chrome.storage.local.get(['profiles'], (result) => {
            const profiles = result.profiles || { default: {} };
            if (!profiles[currentProfile]) profiles[currentProfile] = {};
            if (!profiles[currentProfile][key]) profiles[currentProfile][key] = [];

            if (!profiles[currentProfile][key].includes(value)) {
                profiles[currentProfile][key].push(value);
            }

            chrome.storage.local.set({ profiles }, () => {
                loadFields(searchInput.value);
            });
        });
    }

    function editFieldValue(key, index, newValue) {
        chrome.storage.local.get(['profiles'], (result) => {
            const profiles = result.profiles || { default: {} };
            if (profiles[currentProfile] && profiles[currentProfile][key]) {
                profiles[currentProfile][key][index] = newValue;
                chrome.storage.local.set({ profiles }, () => {
                    loadFields(searchInput.value);
                });
            }
        });
    }

    function deleteFieldValue(key, index) {
        chrome.storage.local.get(['profiles'], (result) => {
            const profiles = result.profiles || { default: {} };
            if (profiles[currentProfile] && profiles[currentProfile][key]) {
                profiles[currentProfile][key].splice(index, 1);
                if (profiles[currentProfile][key].length === 0) {
                    delete profiles[currentProfile][key];
                }
                chrome.storage.local.set({ profiles }, () => {
                    loadFields(searchInput.value);
                });
            }
        });
    }

    function deleteField(key) {
        chrome.storage.local.get(['profiles'], (result) => {
            const profiles = result.profiles || { default: {} };
            if (profiles[currentProfile]) {
                delete profiles[currentProfile][key];
                chrome.storage.local.set({ profiles }, () => {
                    loadFields(searchInput.value);
                });
            }
        });
    }

    // ========================
    // IMPORT / EXPORT
    // ========================

    function exportData() {
        chrome.storage.local.get(null, (data) => {
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `formfill-backup-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
        });
    }

    function importData(e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const data = JSON.parse(event.target.result);
                // Validate structure
                if (data.profiles || data.fields) {
                    // If old format (fields), migrate
                    if (data.fields && !data.profiles) {
                        data.profiles = { default: data.fields };
                        delete data.fields;
                    }
                    chrome.storage.local.set(data, () => {
                        loadProfiles();
                        loadFields();
                    });
                } else {
                    alert('Invalid file format.');
                }
            } catch (err) {
                alert('Error reading file: ' + err.message);
            }
        };
        reader.readAsText(file);
        fileImport.value = ''; // Reset
    }

    // ========================
    // MODAL HELPERS
    // ========================

    function openModal(title, bodyHtml, onConfirm) {
        modalTitle.textContent = title;
        modalBody.innerHTML = bodyHtml;
        modalCallback = onConfirm;
        modalOverlay.classList.add('active');
        // Focus first input
        const firstInput = modalBody.querySelector('input, textarea');
        if (firstInput) setTimeout(() => firstInput.focus(), 50);
    }

    function closeModal() {
        modalOverlay.classList.remove('active');
        modalCallback = null;
    }

    // ========================
    // UTILITIES
    // ========================

    function getFieldIcon(key) {
        const k = key.toLowerCase();
        if (k.includes('email') || k.includes('mail')) return '📧';
        if (k.includes('phone') || k.includes('tel') || k.includes('mobile')) return '📱';
        if (k.includes('name') || k.includes('first') || k.includes('last')) return '👤';
        if (k.includes('address') || k.includes('city') || k.includes('zip') || k.includes('state')) return '📍';
        if (k.includes('company') || k.includes('org')) return '🏢';
        if (k.includes('linkedin')) return '💼';
        if (k.includes('github') || k.includes('git')) return '💻';
        if (k.includes('website') || k.includes('url') || k.includes('portfolio')) return '🌐';
        if (k.includes('about') || k.includes('bio') || k.includes('summary') || k.includes('description') || k.includes('cover') || k.includes('letter')) return '📝';
        if (k.includes('salary') || k.includes('pay') || k.includes('compensation')) return '💰';
        if (k.includes('experience') || k.includes('year')) return '📅';
        if (k.includes('skill') || k.includes('tech')) return '🛠️';
        if (k.includes('education') || k.includes('degree') || k.includes('university')) return '🎓';
        if (k.includes('password') || k.includes('pass')) return '🔒';
        return '📄';
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
});
