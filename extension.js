const vscode = require('vscode');
const http = require('http');

let statusBarItem = null;
let retryCount = 0;
let isActive = false;
let pollingInterval = null;
let cdpSocket = null;

// The script to inject via CDP
const AUTO_RETRY_SCRIPT = `
(function() {
    if (window.__autoRetryInjected) return;
    window.__autoRetryInjected = true;
    
    let retryCount = 0;
    let lastClickTime = 0;
    const COOLDOWN = 3000;
    const CHECK_INTERVAL = 1500;

    // Error indicators that suggest a failure has occurred
    const ERROR_INDICATORS = [
        'something went wrong',
        'error occurred',
        'failed to',
        'request failed',
        'network error',
        'unable to',
        'couldn\\'t complete',
        'generation failed',
        'an error',
        'try again'
    ];

    function hasErrorContext(doc) {
        if (!doc) return false;
        try {
            // Check for error-related text in the document
            const bodyText = doc.body?.innerText?.toLowerCase() || '';
            for (const indicator of ERROR_INDICATORS) {
                if (bodyText.includes(indicator)) {
                    return true;
                }
            }
            // Check for common error CSS classes
            const errorElements = doc.querySelectorAll('.error, .error-message, [class*="error"], [class*="failed"], [class*="failure"], .notification-error');
            if (errorElements.length > 0) {
                for (const el of errorElements) {
                    if (el.offsetParent !== null) { // Is visible
                        return true;
                    }
                }
            }
        } catch (e) {}
        return false;
    }

    function searchDocument(doc, label) {
        if (!doc) return false;
        try {
            // CRITICAL: Only proceed if there's an error context
            if (!hasErrorContext(doc)) {
                return false;
            }

            const selectors = ['.monaco-button', 'button', '[role="button"]', '.action-label'];
            for (const selector of selectors) {
                const elements = doc.querySelectorAll(selector);
                for (const el of elements) {
                    const text = el.textContent?.trim().toLowerCase();
                    if ((text === 'retry' || text === 'try again') && !el.disabled && el.offsetParent !== null) {
                        const now = Date.now();
                        if (now - lastClickTime < COOLDOWN) return false;
                        lastClickTime = now;
                        retryCount++;
                        console.log('[Auto-Retry Extension] Error detected! Clicked "' + text + '" (#' + retryCount + ')');
                        el.click();
                        return true;
                    }
                }
            }
        } catch (e) {}
        return false;
    }

    function checkForRetry() {
        if (searchDocument(document, 'main')) return;
        document.querySelectorAll('iframe, webview').forEach((frame, i) => {
            try {
                const doc = frame.contentDocument || frame.contentWindow?.document;
                if (searchDocument(doc, 'webview-' + i)) return;
            } catch (e) {}
        });
    }

    window.__autoRetryInterval = setInterval(checkForRetry, CHECK_INTERVAL);
    console.log('[Auto-Retry Extension] Script injected (with error context detection)');
})();
`;

/**
 * Find available CDP debugging port
 */
async function findCDPPort() {
    // Check common debugging ports - 9222 is the one we configure in the launcher
    const ports = [9222, 9000, 9001, 9002, 9003];
    for (const port of ports) {
        try {
            const available = await checkPort(port);
            if (available) return port;
        } catch (e) {
            // Port not available
        }
    }
    return null;
}

function checkPort(port) {
    return new Promise((resolve) => {
        const timeout = setTimeout(() => resolve(false), 1000);
        const req = http.get(`http://127.0.0.1:${port}/json/version`, (res) => {
            clearTimeout(timeout);
            resolve(res.statusCode === 200);
        });
        req.on('error', () => {
            clearTimeout(timeout);
            resolve(false);
        });
        req.setTimeout(1000, () => {
            req.destroy();
            resolve(false);
        });
    });
}

/**
 * Get CDP targets (pages/webviews)
 */
function getCDPTargets(port) {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => resolve([]), 2000);
        const req = http.get(`http://127.0.0.1:${port}/json/list`, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                clearTimeout(timeout);
                try {
                    resolve(JSON.parse(data));
                } catch (e) {
                    resolve([]);
                }
            });
        });
        req.on('error', () => {
            clearTimeout(timeout);
            resolve([]);
        });
    });
}

/**
 * Inject script via CDP
 */
async function injectViaCDP() {
    try {
        const port = await findCDPPort();
        if (!port) {
            console.log('[Auto-Retry] No CDP port found. Antigravity may not have debugging enabled.');
            return false;
        }

        const targets = await getCDPTargets(port);
        const webviewTarget = targets.find(t =>
            t.webSocketDebuggerUrl &&
            (t.type === 'page' || t.type === 'webview' || t.url?.includes('antigravity'))
        );

        if (!webviewTarget) {
            console.log('[Auto-Retry] No suitable CDP target found');
            return false;
        }

        // Use WebSocket to inject
        const WebSocket = require('ws');
        const ws = new WebSocket(webviewTarget.webSocketDebuggerUrl);

        return new Promise((resolve) => {
            ws.on('open', () => {
                const message = JSON.stringify({
                    id: 1,
                    method: 'Runtime.evaluate',
                    params: {
                        expression: AUTO_RETRY_SCRIPT,
                        includeCommandLineAPI: true
                    }
                });
                ws.send(message);

                ws.on('message', (data) => {
                    const response = JSON.parse(data.toString());
                    if (response.id === 1) {
                        console.log('[Auto-Retry] Script injected via CDP');
                        cdpSocket = ws;
                        resolve(true);
                    }
                });
            });

            ws.on('error', (e) => {
                console.log('[Auto-Retry] CDP WebSocket error:', e.message);
                resolve(false);
            });

            setTimeout(() => resolve(false), 5000);
        });
    } catch (error) {
        console.log('[Auto-Retry] CDP injection failed:', error.message);
        return false;
    }
}

/**
 * Fallback: Try internal commands (Pesosz strategy)
 */
async function tryInternalCommands() {
    try {
        // These are internal Antigravity commands that may handle retry
        await vscode.commands.executeCommand('antigravity.agent.retry');
    } catch (e) { /* Command doesn't exist */ }

    try {
        await vscode.commands.executeCommand('workbench.action.chat.retry');
    } catch (e) { /* Command doesn't exist */ }
}

function updateStatusBar() {
    if (statusBarItem) {
        if (isActive) {
            statusBarItem.text = `$(sync~spin) Auto-Retry: ${retryCount}`;
            statusBarItem.tooltip = 'Auto-Retry active. Click to stop.';
            statusBarItem.backgroundColor = undefined;
        } else {
            statusBarItem.text = '$(circle-slash) Auto-Retry: OFF';
            statusBarItem.tooltip = 'Auto-Retry disabled. Click to start.';
        }
    }
}

async function startAutoRetry(context) {
    const config = vscode.workspace.getConfiguration('antigravity-auto-retry');
    const useCDP = config.get('useCDP', true);
    const intervalMs = config.get('intervalMs', 1500);

    isActive = true;
    updateStatusBar();

    if (useCDP) {
        // Try CDP injection
        const success = await injectViaCDP();
        if (success) {
            vscode.window.showInformationMessage('🔄 Auto-Retry: Active (CDP injection)');
        } else {
            vscode.window.showWarningMessage('🔄 Auto-Retry: CDP unavailable, using command fallback');
            // Start polling with internal commands
            pollingInterval = setInterval(tryInternalCommands, intervalMs);
        }
    } else {
        // Use command-based fallback
        pollingInterval = setInterval(tryInternalCommands, intervalMs);
        vscode.window.showInformationMessage('🔄 Auto-Retry: Active (command mode)');
    }
}

function stopAutoRetry() {
    isActive = false;

    if (pollingInterval) {
        clearInterval(pollingInterval);
        pollingInterval = null;
    }

    if (cdpSocket) {
        // Stop the injected script
        try {
            cdpSocket.send(JSON.stringify({
                id: 999,
                method: 'Runtime.evaluate',
                params: {
                    expression: 'if(window.__autoRetryInterval) clearInterval(window.__autoRetryInterval);'
                }
            }));
            cdpSocket.close();
        } catch (e) { }
        cdpSocket = null;
    }

    updateStatusBar();
    vscode.window.showInformationMessage('⏹️ Auto-Retry: Stopped');
}

function showStatus() {
    const status = isActive ? 'ACTIVE' : 'STOPPED';
    const method = cdpSocket ? 'CDP Injection' : 'Command Fallback';
    vscode.window.showInformationMessage(
        `Auto-Retry Status: ${status} | Retries: ${retryCount} | Method: ${method}`
    );
}

function activate(context) {
    console.log('[Auto-Retry] Extension activating...');

    // Create status bar item
    statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusBarItem.command = 'antigravity-auto-retry.status';
    context.subscriptions.push(statusBarItem);
    statusBarItem.show();

    // Register commands
    context.subscriptions.push(
        vscode.commands.registerCommand('antigravity-auto-retry.start', () => startAutoRetry(context)),
        vscode.commands.registerCommand('antigravity-auto-retry.stop', stopAutoRetry),
        vscode.commands.registerCommand('antigravity-auto-retry.status', showStatus)
    );

    // Auto-start if enabled
    const config = vscode.workspace.getConfiguration('antigravity-auto-retry');
    if (config.get('enabled', true)) {
        // Delay to let Antigravity fully initialize
        setTimeout(() => startAutoRetry(context), 5000);
    }

    updateStatusBar();
    console.log('[Auto-Retry] Extension activated');
}

function deactivate() {
    stopAutoRetry();
}

module.exports = { activate, deactivate };
