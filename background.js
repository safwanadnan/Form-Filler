// Background Service Worker

chrome.runtime.onInstalled.addListener(() => {
    console.log("Auto Form Filler installed.");

    // Initialize storage if needed
    chrome.storage.local.get(['fields'], (result) => {
        if (!result.fields) {
            chrome.storage.local.set({ fields: {} });
        }
    });

    // Create Context Menu (Optional for now)
    chrome.contextMenus.create({
        id: "save-field",
        title: "Save selection as new response",
        contexts: ["selection"]
    });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === "save-field" && info.selectionText) {
        // Logic to open a dialog to save this text
        // Since we can't open a popup programmatically, we might send a message to content script
        // to show a modal.
        console.log("Selected text to save:", info.selectionText);
    }
});
