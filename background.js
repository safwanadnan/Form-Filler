// ================================
// AUTO FORM FILLER - BACKGROUND.JS
// ================================

chrome.runtime.onInstalled.addListener(() => {
    console.log("Auto Form Filler installed.");

    // Initialize storage with profile structure
    chrome.storage.local.get(['profiles'], (result) => {
        if (!result.profiles) {
            // Migrate old format if exists
            chrome.storage.local.get(['fields'], (oldResult) => {
                const profiles = { default: oldResult.fields || {} };
                chrome.storage.local.set({
                    profiles,
                    currentProfile: 'default',
                    settings: {
                        autoDetect: true,
                        overwrite: false,
                        notifications: true,
                    }
                }, () => {
                    // Clean up old format
                    if (oldResult.fields) {
                        chrome.storage.local.remove('fields');
                    }
                });
            });
        }
    });

    // Context Menu: Save selection
    chrome.contextMenus.create({
        id: "aff-save-selection",
        title: "💾 Save as Form Filler response",
        contexts: ["selection"]
    });
});

// Context Menu Click Handler
chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === "aff-save-selection" && info.selectionText) {
        // Send message to content script to show save modal
        chrome.tabs.sendMessage(tab.id, {
            action: 'save_text',
            text: info.selectionText
        });
    }
});

// Keyboard Shortcut Handler
chrome.commands?.onCommand?.addListener((command) => {
    if (command === 'fill-all') {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]) {
                chrome.tabs.sendMessage(tabs[0].id, { action: 'trigger_fill_all' });
            }
        });
    }
});
