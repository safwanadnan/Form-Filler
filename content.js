// ================================
// AUTO FORM FILLER - CONTENT.JS
// ================================

(() => {
    'use strict';

    console.log("Auto Form Filler: Content script loaded.");

    let savedFields = {};
    let currentProfile = 'default';
    let settings = { autoDetect: true, overwrite: false, notifications: true };

    // ========================
    // INITIALIZATION
    // ========================

    chrome.storage.local.get(['profiles', 'currentProfile', 'settings'], (result) => {
        const profiles = result.profiles || { default: {} };
        currentProfile = result.currentProfile || 'default';
        savedFields = profiles[currentProfile] || {};
        settings = result.settings || settings;
        if (settings.autoDetect) init();
    });

    chrome.storage.onChanged.addListener((changes, namespace) => {
        if (namespace === 'local') {
            if (changes.profiles) {
                const profiles = changes.profiles.newValue || {};
                savedFields = profiles[currentProfile] || {};
            }
            if (changes.currentProfile) {
                currentProfile = changes.currentProfile.newValue || 'default';
                chrome.storage.local.get(['profiles'], (result) => {
                    const profiles = result.profiles || {};
                    savedFields = profiles[currentProfile] || {};
                });
            }
            if (changes.settings) {
                settings = changes.settings.newValue || settings;
            }
        }
    });

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'trigger_fill_all') {
            if (request.profile) currentProfile = request.profile;
            chrome.storage.local.get(['profiles'], (result) => {
                savedFields = (result.profiles || {})[currentProfile] || {};
                const count = autoFillForms();
                sendResponse({ filled: count });
            });
            return true; // async response
        }
        if (request.action === 'scan_fields') {
            const fields = scanPageFields();
            sendResponse({ fields });
            return true;
        }
        if (request.action === 'save_text') {
            showSaveModal(request.text);
        }
    });

    // ========================
    // INIT & OBSERVE
    // ========================

    function init() {
        // Wait for DOM to be ready
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => processInputs());
        } else {
            processInputs();
        }

        const observer = new MutationObserver((mutations) => {
            let shouldProcess = false;
            for (const mutation of mutations) {
                if (mutation.addedNodes.length > 0) {
                    for (const node of mutation.addedNodes) {
                        if (node.nodeType === Node.ELEMENT_NODE && !node.classList?.contains('aff-overlay-icon') && !node.classList?.contains('aff-overlay-menu')) {
                            shouldProcess = true;
                            break;
                        }
                    }
                }
                if (shouldProcess) break;
            }
            if (shouldProcess) {
                requestAnimationFrame(processInputs);
            }
        });

        observer.observe(document.body, { childList: true, subtree: true });

        window.addEventListener('scroll', () => requestAnimationFrame(updateOverlayPositions), true);
        window.addEventListener('resize', () => requestAnimationFrame(updateOverlayPositions));
    }

    // ========================
    // FIELD DETECTION
    // ========================

    const FIELD_ALIASES = {
        'firstname': ['first_name', 'fname', 'first-name', 'givenname', 'given_name', 'given-name'],
        'lastname': ['last_name', 'lname', 'last-name', 'surname', 'family_name', 'familyname'],
        'email': ['e-mail', 'emailaddress', 'email_address', 'user_email', 'useremail'],
        'phone': ['telephone', 'tel', 'phonenumber', 'phone_number', 'mobile', 'cell'],
        'address': ['street', 'streetaddress', 'street_address', 'address1', 'address_line_1'],
        'city': ['town', 'locality'],
        'state': ['province', 'region'],
        'zip': ['zipcode', 'zip_code', 'postalcode', 'postal_code', 'postcode'],
        'country': ['nation'],
        'company': ['organization', 'org', 'employer', 'company_name'],
        'linkedin': ['linkedin_url', 'linkedinurl', 'linkedin_profile'],
        'github': ['github_url', 'githuburl', 'github_profile'],
        'website': ['url', 'homepage', 'portfolio', 'personal_website', 'web'],
        'about': ['bio', 'summary', 'description', 'about_me', 'about_you', 'tell_us', 'cover_letter', 'coverletter'],
        'salary': ['compensation', 'expected_salary', 'desired_salary', 'pay'],
        'experience': ['years_experience', 'work_experience', 'years_of_experience'],
    };

    function normalizeFieldName(raw) {
        if (!raw) return '';
        return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    function getFieldIdentifiers(input) {
        const identifiers = [];

        // Direct attributes
        ['name', 'id', 'autocomplete'].forEach(attr => {
            if (input[attr]) identifiers.push(input[attr]);
        });

        // Placeholder
        if (input.placeholder) identifiers.push(input.placeholder);

        // aria-label
        if (input.getAttribute('aria-label')) identifiers.push(input.getAttribute('aria-label'));

        // Associated label
        if (input.id) {
            const label = document.querySelector(`label[for="${input.id}"]`);
            if (label) identifiers.push(label.textContent.trim());
        }

        // Parent label
        const parentLabel = input.closest('label');
        if (parentLabel) identifiers.push(parentLabel.textContent.trim());

        return identifiers.map(id => id.toLowerCase().trim()).filter(Boolean);
    }

    function findBestMatch(identifiers) {
        // 1. Direct match
        for (const id of identifiers) {
            const normalized = normalizeFieldName(id);
            if (savedFields[id]) return { key: id, values: savedFields[id] };
            if (savedFields[normalized]) return { key: normalized, values: savedFields[normalized] };
        }

        // 2. Alias expansion match
        for (const id of identifiers) {
            const normalized = normalizeFieldName(id);
            for (const [canonical, aliases] of Object.entries(FIELD_ALIASES)) {
                const allNames = [canonical, ...aliases].map(normalizeFieldName);
                if (allNames.includes(normalized)) {
                    // Check if canonical or any alias exists in saved fields
                    for (const name of allNames) {
                        if (savedFields[name]) return { key: name, values: savedFields[name] };
                    }
                    // Check original keys
                    if (savedFields[canonical]) return { key: canonical, values: savedFields[canonical] };
                }
            }
        }

        // 3. Fuzzy partial match
        for (const id of identifiers) {
            const normalized = normalizeFieldName(id);
            if (normalized.length < 3) continue; // too short for fuzzy
            for (const key of Object.keys(savedFields)) {
                const normalizedKey = normalizeFieldName(key);
                if (normalizedKey.includes(normalized) || normalized.includes(normalizedKey)) {
                    return { key, values: savedFields[key] };
                }
            }
        }

        return null;
    }

    function getInputKey(input) {
        return (input.name || input.id || input.placeholder || '').toLowerCase().replace(/\s+/g, '_');
    }

    // ========================
    // OVERLAY SYSTEM
    // ========================

    function processInputs() {
        const selector = [
            'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])',
            'textarea',
            'select'
        ].join(', ');

        document.querySelectorAll(selector).forEach(input => {
            if (!input.dataset.affProcessed) {
                attachOverlay(input);
                input.dataset.affProcessed = "true";
            }
        });
    }

    function attachOverlay(input) {
        const overlay = document.createElement('div');
        overlay.className = 'aff-overlay-icon';
        overlay.innerText = '⚡';
        overlay.title = "Form Filler";

        document.body.appendChild(overlay);
        positionOverlay(input, overlay);

        overlay.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            showMenu(input, overlay);
        });

        // Show/hide
        overlay.style.opacity = '0';
        overlay.style.pointerEvents = 'none';
        overlay.style.transition = 'opacity 0.15s, transform 0.15s';

        const show = () => {
            overlay.style.opacity = '1';
            overlay.style.pointerEvents = 'auto';
            positionOverlay(input, overlay);
        };

        const hide = () => {
            setTimeout(() => {
                try {
                    if (!overlay.matches(':hover') && !input.matches(':focus')) {
                        overlay.style.opacity = '0';
                        overlay.style.pointerEvents = 'none';
                    }
                } catch (e) { /* element removed */ }
            }, 150);
        };

        input.addEventListener('focus', show);
        input.addEventListener('mouseenter', show);
        input.addEventListener('mouseleave', hide);
        input.addEventListener('blur', hide);
        overlay.addEventListener('mouseenter', show);
        overlay.addEventListener('mouseleave', hide);

        input._affOverlay = overlay;
    }

    function positionOverlay(input, overlay) {
        const rect = input.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) {
            overlay.style.display = 'none';
            return;
        }
        overlay.style.display = 'flex';

        const size = 22;
        overlay.style.top = `${rect.top + window.scrollY + (rect.height - size) / 2}px`;
        overlay.style.left = `${rect.right + window.scrollX - size - 6}px`;
    }

    function updateOverlayPositions() {
        document.querySelectorAll('[data-aff-processed="true"]').forEach(input => {
            if (input._affOverlay) {
                positionOverlay(input, input._affOverlay);
            }
        });
    }

    // ========================
    // MENU
    // ========================

    function showMenu(input, overlay) {
        closeAllMenus();

        const menu = document.createElement('div');
        menu.className = 'aff-overlay-menu';

        const identifiers = getFieldIdentifiers(input);
        const match = findBestMatch(identifiers);
        const fieldKey = getInputKey(input);

        // Header
        const header = document.createElement('div');
        header.className = 'aff-menu-header';
        header.innerText = fieldKey ? `Field: ${fieldKey}` : 'Unnamed field';
        menu.appendChild(header);

        // Saved values
        if (match && match.values.length > 0) {
            match.values.forEach(val => {
                const item = document.createElement('div');
                item.className = 'aff-menu-item';
                const displayVal = val.length > 50 ? val.substring(0, 50) + '...' : val;
                item.innerHTML = `<span class="aff-item-icon">📝</span> ${escapeHtml(displayVal)}`;
                item.title = val;
                item.addEventListener('click', () => {
                    setInputValue(input, val);
                    closeAllMenus();
                    showToast(`Filled "${fieldKey}"`, 'success');
                });
                menu.appendChild(item);
            });
        } else {
            const item = document.createElement('div');
            item.className = 'aff-menu-item aff-muted';
            item.innerHTML = `<span class="aff-item-icon">—</span> No saved values`;
            menu.appendChild(item);
        }

        // Divider
        const divider = document.createElement('div');
        divider.className = 'aff-menu-divider';
        menu.appendChild(divider);

        // Save current
        if (input.value && input.value.trim()) {
            const saveItem = document.createElement('div');
            saveItem.className = 'aff-menu-item';
            saveItem.innerHTML = `<span class="aff-item-icon">💾</span> Save current value`;
            saveItem.addEventListener('click', () => {
                const key = fieldKey || prompt("Enter a name for this field:");
                if (key) {
                    saveFieldFromPage(key, input.value.trim());
                }
                closeAllMenus();
            });
            menu.appendChild(saveItem);
        }

        // Save as new name
        const saveAsItem = document.createElement('div');
        saveAsItem.className = 'aff-menu-item';
        saveAsItem.innerHTML = `<span class="aff-item-icon">✏️</span> Save as custom name...`;
        saveAsItem.addEventListener('click', () => {
            closeAllMenus();
            const name = prompt("Enter a field name to save as:");
            const val = input.value.trim() || prompt("Enter the value:");
            if (name && val) {
                saveFieldFromPage(name.toLowerCase().replace(/\s+/g, '_'), val);
            }
        });
        menu.appendChild(saveAsItem);

        // Position
        document.body.appendChild(menu);
        const overlayRect = overlay.getBoundingClientRect();
        let top = overlayRect.bottom + window.scrollY + 4;
        let left = overlayRect.left + window.scrollX;

        // Prevent off-screen
        const menuRect = menu.getBoundingClientRect();
        if (left + menuRect.width > window.innerWidth) {
            left = window.innerWidth - menuRect.width - 10;
        }
        if (top + menuRect.height > window.scrollY + window.innerHeight) {
            top = overlayRect.top + window.scrollY - menuRect.height - 4;
        }

        menu.style.top = `${top}px`;
        menu.style.left = `${left}px`;

        setTimeout(() => {
            document.addEventListener('click', closeAllMenus, { once: true });
        }, 0);
    }

    function closeAllMenus() {
        document.querySelectorAll('.aff-overlay-menu').forEach(m => m.remove());
    }

    // ========================
    // SAVE MODAL (from context menu)
    // ========================

    function showSaveModal(text) {
        // Remove existing modals
        document.querySelectorAll('.aff-modal-overlay').forEach(m => m.remove());

        const overlay = document.createElement('div');
        overlay.className = 'aff-modal-overlay';
        overlay.innerHTML = `
            <div class="aff-modal">
                <div class="aff-modal-header">
                    <span>💾 Save Response</span>
                    <button class="aff-modal-close">&times;</button>
                </div>
                <div class="aff-modal-body">
                    <label>Field Name</label>
                    <input type="text" id="aff-save-name" placeholder="e.g., bio, cover_letter, about">
                    <label>Value</label>
                    <textarea id="aff-save-value" rows="4">${escapeHtml(text || '')}</textarea>
                </div>
                <div class="aff-modal-footer">
                    <button class="aff-modal-btn cancel">Cancel</button>
                    <button class="aff-modal-btn confirm">Save</button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        // Focus name input
        setTimeout(() => overlay.querySelector('#aff-save-name')?.focus(), 50);

        overlay.querySelector('.aff-modal-close').addEventListener('click', () => overlay.remove());
        overlay.querySelector('.cancel').addEventListener('click', () => overlay.remove());
        overlay.querySelector('.confirm').addEventListener('click', () => {
            const name = overlay.querySelector('#aff-save-name').value.trim().toLowerCase().replace(/\s+/g, '_');
            const value = overlay.querySelector('#aff-save-value').value.trim();
            if (name && value) {
                saveFieldFromPage(name, value);
                overlay.remove();
            }
        });
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) overlay.remove();
        });
    }

    // ========================
    // SCAN & AUTOFILL
    // ========================

    function scanPageFields() {
        const selector = 'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, select';
        const inputs = document.querySelectorAll(selector);
        const fields = [];

        inputs.forEach(input => {
            const identifiers = getFieldIdentifiers(input);
            const key = getInputKey(input);
            const match = findBestMatch(identifiers);
            fields.push({
                key: key || 'unnamed',
                type: input.type || input.tagName.toLowerCase(),
                hasMatch: !!match,
                matchKey: match?.key || null,
                value: input.value || '',
            });
        });

        return fields;
    }

    function autoFillForms() {
        const selector = 'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, select';
        const inputs = document.querySelectorAll(selector);
        let count = 0;

        inputs.forEach(input => {
            if (!settings.overwrite && input.value) return;

            const identifiers = getFieldIdentifiers(input);
            const match = findBestMatch(identifiers);

            if (match && match.values.length > 0) {
                setInputValue(input, match.values[0]);
                count++;

                // Visual feedback
                input.style.transition = 'box-shadow 0.3s';
                input.style.boxShadow = '0 0 0 2px rgba(34, 197, 94, 0.5)';
                setTimeout(() => {
                    input.style.boxShadow = '';
                }, 2000);
            }
        });

        showToast(`Filled ${count} field${count !== 1 ? 's' : ''}`, count > 0 ? 'success' : 'info');
        return count;
    }

    // ========================
    // HELPERS
    // ========================

    function setInputValue(input, value) {
        // Handle React/Vue synthetic events
        const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
            input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype, 'value'
        )?.set;

        if (nativeInputValueSetter) {
            nativeInputValueSetter.call(input, value);
        } else {
            input.value = value;
        }

        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new Event('blur', { bubbles: true }));
    }

    function saveFieldFromPage(key, value) {
        chrome.storage.local.get(['profiles'], (result) => {
            const profiles = result.profiles || { default: {} };
            if (!profiles[currentProfile]) profiles[currentProfile] = {};
            if (!profiles[currentProfile][key]) profiles[currentProfile][key] = [];

            if (!profiles[currentProfile][key].includes(value)) {
                profiles[currentProfile][key].push(value);
                savedFields = profiles[currentProfile];
                chrome.storage.local.set({ profiles }, () => {
                    showToast(`Saved "${key}"`, 'success');
                });
            } else {
                showToast(`Already saved`, 'info');
            }
        });
    }

    function showToast(message, type = 'info') {
        if (!settings.notifications) return;

        // Remove existing toasts
        document.querySelectorAll('.aff-toast').forEach(t => t.remove());

        const toast = document.createElement('div');
        toast.className = `aff-toast ${type}`;
        const icons = { success: '✅', info: 'ℹ️', error: '❌' };
        toast.innerHTML = `${icons[type] || '⚡'} ${escapeHtml(message)}`;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 3000);
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
})();
