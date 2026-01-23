# 🔄 Antigravity Auto-Retry Extension

Automatically clicks the **Retry** button when Google Antigravity agent fails during code generation. No more babysitting your AI coding assistant!

## ✨ Features

- **Automatic Retry**: Detects "Retry" and "Try Again" buttons and clicks them automatically
- **CDP Injection**: Uses Chrome DevTools Protocol for reliable DOM access
- **Status Bar**: Shows real-time status and retry count
- **Configurable**: Adjust check interval and enable/disable at will
- **Non-invasive**: Does nothing until a failure is detected

## 📋 Prerequisites

**Important**: Antigravity must be launched with debugging enabled for CDP injection to work.

### Option 1: Desktop File Method (Recommended)

Edit your Antigravity desktop file to include the debugging flag:

```bash
# Edit ~/.local/share/applications/antigravity.desktop
Exec=/usr/share/antigravity/antigravity --remote-debugging-port=9222 %F
```

### Option 2: Launch Script (Linux)

Create a launch script:

```bash
#!/bin/bash
/usr/share/antigravity/antigravity --remote-debugging-port=9222 "$@"
```

### Option 3: Windows - Desktop Shortcut (Recommended)

1. **Right-click on your desktop** → New → Shortcut
2. **Set the target** to include the debugging flag:

```
"C:\Users\<YourUsername>\AppData\Local\Programs\Antigravity\Antigravity.exe" --remote-debugging-port=9222
```

3. **Name the shortcut** (e.g., "Antigravity (Debug)")
4. **Right-click → Pin to taskbar** so you always launch with debugging enabled

### Option 4: Windows - Modify Existing Shortcut

1. **Right-click** on your existing Antigravity shortcut
2. Click **Properties**
3. In the **Target** field, append ` --remote-debugging-port=9222`
4. Click **OK**

### Option 5: Windows - Batch Script

Create `launch-antigravity-debug.bat`:

```batch
@echo off
start "" "C:\Users\%USERNAME%\AppData\Local\Programs\Antigravity\Antigravity.exe" --remote-debugging-port=9222
```

### Option 6: Windows - PowerShell

```powershell
& "C:\Users\$env:USERNAME\AppData\Local\Programs\Antigravity\Antigravity.exe" --remote-debugging-port=9222
```

## 📦 Installation

### From VSIX File

1. Download the latest `.vsix` file from [Releases](https://github.com/james-hr/antigravity-auto-retry/releases)
2. In Antigravity/VS Code, press `Ctrl+Shift+P`
3. Type: `Extensions: Install from VSIX...`
4. Select the downloaded `.vsix` file

### From Command Line

```bash
antigravity --install-extension antigravity-auto-retry-2.0.1.vsix
```

## 🎮 Commands

| Command | Description |
|---------|-------------|
| `Auto-Retry: Start` | Manually start monitoring |
| `Auto-Retry: Stop` | Stop monitoring |
| `Auto-Retry: Show Status` | Display current status |

## ⚙️ Configuration

| Setting | Default | Description |
|---------|---------|-------------|
| `antigravity-auto-retry.enabled` | `true` | Auto-start on Antigravity launch |
| `antigravity-auto-retry.intervalMs` | `1500` | Check interval in milliseconds |
| `antigravity-auto-retry.useCDP` | `true` | Use CDP injection (recommended) |

## 🔧 How It Works

1. **On Startup**: Extension waits 5 seconds for Antigravity to initialize
2. **CDP Connection**: Connects to Antigravity via Chrome DevTools Protocol on port 9222
3. **Script Injection**: Injects a monitoring script into the main webview
4. **Monitoring**: Checks every 1.5s for "Retry" or "Try Again" buttons
5. **Auto-Click**: When found, clicks the button with a 3-second cooldown

## 🐛 Troubleshooting

### "CDP unavailable" Warning

Make sure Antigravity is launched with `--remote-debugging-port=9222`. Check with:

```bash
curl http://127.0.0.1:9222/json/version
```

### Extension Not Activating

The extension only activates after Antigravity fully loads. Wait ~10 seconds after startup.

### Status Bar Not Showing

Check if the extension is enabled in the Extensions panel.

## 📄 License

MIT License - feel free to use, modify, and distribute!

## 🤝 Contributing

Issues and PRs welcome on [GitHub](https://github.com/james-hr/antigravity-auto-retry)!
