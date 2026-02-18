// Auto Form Filler - Content Script

console.log("Auto Form Filler: Content script loaded.");

let savedFields = {};

// Initial Load
chrome.storage.local.get(['fields'], (result) => {
    savedFields = result.fields || {};
    init();
});

// Listen for updates from Popup
chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local' && changes.fields) {
        savedFields = changes.fields.newValue;
    }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'trigger_fill_all') {
        autoFillForms();
    }
});

function init() {
    processInputs();

    // Observer for dynamic content
    const observer = new MutationObserver((mutations) => {
        let shouldProcess = false;
        mutations.forEach((mutation) => {
            if (mutation.addedNodes.length > 0) {
                shouldProcess = true;
            }
        });
        if (shouldProcess) {
            processInputs();
        }
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    // Handle scroll/resize to update overlay positions
    window.addEventListener('scroll', updateOverlayPositions, true);
    window.addEventListener('resize', updateOverlayPositions);
}

function processInputs() {
    const inputs = document.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select');
    inputs.forEach(input => {
        if (!input.dataset.affProcessed) {
            attachOverlay(input);
            input.dataset.affProcessed = "true";
        }
    });
}

function attachOverlay(input) {
    // Create the icon wrapper
    const overlay = document.createElement('div');
    overlay.className = 'aff-overlay-icon';
    overlay.innerText = '⚡'; // Unicode lightning bolt
    overlay.title = "Auto Form Filler";

    // Store reference to input
    overlay.dataset.targetInput = input.name || input.id;

    // Initial positioning
    document.body.appendChild(overlay);
    positionOverlay(input, overlay);

    // Event Listeners
    overlay.addEventListener('click', (e) => {
        e.stopPropagation();
        showMenu(input, overlay);
    });

    // Show/Hide logic
    overlay.style.opacity = '0';
    overlay.style.pointerEvents = 'none';
    overlay.style.transition = 'opacity 0.2s, transform 0.2s';

    const show = () => {
        overlay.style.opacity = '1';
        overlay.style.pointerEvents = 'auto';
        positionOverlay(input, overlay); // Recalculate
    };

    const hide = () => {
        // Delay hide to allow moving mouse to overlay
        setTimeout(() => {
            if (!overlay.matches(':hover') && !input.matches(':focus')) {
                overlay.style.opacity = '0';
                overlay.style.pointerEvents = 'none';
            }
        }, 100);
    };

    input.addEventListener('focus', show);
    input.addEventListener('mouseenter', show);
    input.addEventListener('mouseleave', hide);
    overlay.addEventListener('mouseenter', show);
    overlay.addEventListener('mouseleave', hide);

    // Store overlay ref on input for updates
    input.affOverlay = overlay;
}

function positionOverlay(input, overlay) {
    const rect = input.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return; // invisible

    const scrollX = window.scrollX;
    const scrollY = window.scrollY;

    // Position icon inside the right edge of the input
    const size = 24;
    // Check if input is too small
    if (rect.height < size) {
        overlay.style.width = `${rect.height}px`;
        overlay.style.height = `${rect.height}px`;
        overlay.style.fontSize = '10px';
    }

    overlay.style.top = `${rect.top + scrollY + (rect.height - size) / 2}px`;
    overlay.style.left = `${rect.right + scrollX - size - 8}px`; // 8px padding from right
}

function updateOverlayPositions() {
    const inputs = document.querySelectorAll('input, textarea, select');
    inputs.forEach(input => {
        if (input.affOverlay) {
            positionOverlay(input, input.affOverlay);
        }
    });
}

function showMenu(input, overlay) {
    // Remove existing menus
    closeAllMenus();

    const menu = document.createElement('div');
    menu.className = 'aff-overlay-menu';

    // Find options
    const fieldName = (input.name || input.id || '').toLowerCase();
    const options = findMatchingOptions(fieldName);

    // Header
    const header = document.createElement('div');
    header.className = 'aff-menu-header';
    header.innerText = fieldName ? `Field: ${fieldName}` : 'Unknown Field';
    menu.appendChild(header);

    // Stored Options
    if (options.length > 0) {
        options.forEach(val => {
            const item = document.createElement('div');
            item.className = 'aff-menu-item';
            // Truncate long values for display
            const displayVal = val.length > 30 ? val.substring(0, 30) + '...' : val;
            item.innerText = `Fill: "${displayVal}"`;
            item.addEventListener('click', () => {
                input.value = val;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                closeAllMenus();
            });
            menu.appendChild(item);
        });
    } else {
        const item = document.createElement('div');
        item.className = 'aff-menu-item';
        item.style.color = '#94a3b8';
        item.style.fontStyle = 'italic';
        item.innerText = 'No saved values';
        menu.appendChild(item);
    }

    // Divider
    const divider = document.createElement('div');
    divider.style.height = '1px';
    divider.style.background = '#334155';
    divider.style.margin = '4px 0';
    menu.appendChild(divider);

    // Save Current Option
    if (input.value) {
        const saveItem = document.createElement('div');
        saveItem.className = 'aff-menu-item';
        saveItem.innerText = '💾 Save Current Value';
        saveItem.addEventListener('click', () => {
            if (fieldName) {
                saveField(fieldName, input.value);
            } else {
                const manualName = prompt("Field has no name/id. Enter a name to save as:");
                if (manualName) saveField(manualName.toLowerCase(), input.value);
            }
            closeAllMenus();
        });
        menu.appendChild(saveItem);
    }

    // Position Menu
    document.body.appendChild(menu);
    const overlayRect = overlay.getBoundingClientRect();
    const scrollY = window.scrollY;

    menu.style.top = `${overlayRect.bottom + scrollY + 5}px`;
    menu.style.left = `${overlayRect.left + window.scrollX}px`;

    // Close on click outside
    setTimeout(() => {
        document.addEventListener('click', closeAllMenus, { once: true });
    }, 0);
}

function closeAllMenus() {
    const menus = document.querySelectorAll('.aff-overlay-menu');
    menus.forEach(m => m.remove());
}

function findMatchingOptions(fieldName) {
    if (!fieldName) return [];

    // Direct match
    if (savedFields[fieldName]) return savedFields[fieldName];

    // Partial match
    const matches = [];
    Object.keys(savedFields).forEach(key => {
        if (fieldName.includes(key) || key.includes(fieldName)) {
            matches.push(...savedFields[key]);
        }
    });

    // Deduplicate
    return [...new Set(matches)];
}

function saveField(key, value) {
    if (!savedFields[key]) savedFields[key] = [];
    if (!savedFields[key].includes(value)) {
        savedFields[key].push(value);
        chrome.storage.local.set({ fields: savedFields }, () => {
            console.log(`Saved ${key}: ${value}`);
            // Show feedback
            const toast = document.createElement('div');
            toast.innerText = "Saved!";
            toast.style.position = "fixed";
            toast.style.bottom = "20px";
            toast.style.right = "20px";
            toast.style.background = "#22c55e";
            toast.style.color = "white";
            toast.style.padding = "8px 16px";
            toast.style.borderRadius = "8px";
            toast.style.zIndex = "10002";
            document.body.appendChild(toast);
            setTimeout(() => toast.remove(), 2000);
        });
    }
}

function autoFillForms() {
    const inputs = document.querySelectorAll('input, textarea, select');
    let count = 0;

    // Refresh savedFields just in case
    chrome.storage.local.get(['fields'], (result) => {
        const currentSavedFields = result.fields || {};

        inputs.forEach(input => {
            // Logic to match input to saved field
            const name = input.name || input.id || '';
            const lowerName = name.toLowerCase();

            let match = null;
            // Direct match
            if (currentSavedFields[lowerName]) {
                match = currentSavedFields[lowerName][0];
            } else {
                // Partial match
                for (const key in currentSavedFields) {
                    if (lowerName.includes(key) || key.includes(lowerName)) {
                        match = currentSavedFields[key][0];
                        break;
                    }
                }
            }

            if (match && !input.value) {
                input.value = match;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                count++;
                input.style.border = "2px solid #22c55e"; // Success green border
            }
        });
    });
}
