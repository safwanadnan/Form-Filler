document.addEventListener('DOMContentLoaded', () => {
    const fillAllBtn = document.getElementById('fill-all-btn');
    const fieldsList = document.getElementById('fields-list');
    const searchInput = document.getElementById('search-input');
    const addNewBtn = document.getElementById('add-new-btn');

    // Load saved fields on startup
    loadFields();

    // Event Listeners
    fillAllBtn.addEventListener('click', () => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            const activeTab = tabs[0];
            if (activeTab) {
                chrome.tabs.sendMessage(activeTab.id, { action: 'trigger_fill_all' });
            }
        });
    });

    addNewBtn.addEventListener('click', () => {
        // Simple prompt for now, can be improved to a modal later
        const fieldName = prompt("Enter Field Name (e.g., 'firstname'):");
        if (!fieldName) return;

        const responseValue = prompt(`Enter value for ${fieldName}:`);
        if (!responseValue) return;

        saveField(fieldName.toLowerCase(), responseValue);
    });

    searchInput.addEventListener('input', (e) => {
        loadFields(e.target.value);
    });
});

function loadFields(filter = '') {
    chrome.storage.local.get(['fields'], (result) => {
        const fields = result.fields || {};
        const fieldsListContainer = document.getElementById('fields-list');
        fieldsListContainer.innerHTML = '';

        const fieldKeys = Object.keys(fields).filter(key => key.includes(filter.toLowerCase()));

        if (fieldKeys.length === 0) {
            fieldsListContainer.innerHTML = `
                <div class="empty-state">
                    <p>No matches found.</p>
                </div>
            `;
            return;
        }

        fieldKeys.forEach(key => {
            const values = fields[key]; // Array of values
            const primaryValue = values[0]; // Just show the first one for now

            const item = document.createElement('div');
            item.className = 'field-item';
            item.innerHTML = `
                <div class="field-header">
                    <span class="field-name">${key}</span>
                </div>
                <div class="field-value">${primaryValue}</div>
            `;

            // Add delete/edit functionality later
            fieldsListContainer.appendChild(item);
        });
    });
}

function saveField(key, value) {
    chrome.storage.local.get(['fields'], (result) => {
        const fields = result.fields || {};

        if (!fields[key]) {
            fields[key] = [];
        }

        // Avoid duplicates
        if (!fields[key].includes(value)) {
            fields[key].push(value);
        }

        chrome.storage.local.set({ fields }, () => {
            loadFields(); // Refresh list
        });
    });
}
