# DWG File Support - Installation Guide

## 🎯 Automatic DWG Conversion

The system can **automatically convert DWG files to DXF** format for processing. This requires installing **LibreDWG**.

---

## 📦 Installing LibreDWG

### macOS (Recommended: Homebrew)

```bash
# Install Homebrew if you don't have it
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# Install LibreDWG
brew install libredwg

# Verify installation
dwg2dxf --version
```

### Ubuntu/Debian

```bash
sudo apt-get update
sudo apt-get install libredwg-dev

# Verify installation
dwg2dxf --version
```

### Fedora/RHEL/CentOS

```bash
sudo dnf install libredwg

# Verify installation
dwg2dxf --version
```

### Windows

**Option 1: WSL (Recommended)**
```bash
# Install WSL first, then:
sudo apt-get update
sudo apt-get install libredwg-dev
```

**Option 2: Native Windows**
- Download precompiled binaries from: https://github.com/LibreDWG/libredwg/releases
- Extract and add to PATH

---

## ✅ Verification

After installation, verify it works:

```bash
# Check if dwg2dxf is available
which dwg2dxf

# Check version
dwg2dxf --version
```

You should see something like: `dwg2dxf 0.13.3`

---

## 🚀 How It Works

Once LibreDWG is installed:

1. User uploads a **binary DWG file**
2. System detects it's a DWG that can't be read directly
3. System **automatically converts** DWG → DXF using `dwg2dxf`
4. System processes the DXF file
5. User gets results (no manual steps!)

---

## 🆘 Troubleshooting

### "dwg2dxf: command not found"

LibreDWG is not installed. Follow installation steps above.

### "brew: command not found" (macOS)

Install Homebrew first:
```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

### Permission denied

On Linux, you may need sudo:
```bash
sudo apt-get install libredwg-dev
```

### Conversion fails

- File may be corrupted - try opening in AutoCAD first
- Very new DWG versions might not be supported yet
- Try exporting as DXF from AutoCAD as fallback

---

## 📊 Without LibreDWG

If you can't install LibreDWG, the system can still work with:

✅ **DXF files** - Directly supported, no conversion needed
✅ **Text-based DWG files** - Some older formats
❌ **Binary DWG files** - Requires LibreDWG or manual conversion

---

## 🔄 Alternative: Manual DXF Export

If automatic conversion isn't available:

1. Open DWG in AutoCAD
2. File → Save As → DXF
3. Choose "AutoCAD 2013/LT2013 DXF"
4. Upload the DXF file

---

## 🎯 Quick Test

Test if DWG conversion is working:

```bash
cd python-parser

# Test conversion directly
python3 dwg_converter.py /path/to/test.dwg

# Or test full parser
python3 dwg_parser.py /path/to/test.dwg
```

If LibreDWG is installed, you should see:
```
🔄 Converting DWG to DXF format...
✓ Conversion successful
✓ Successfully loaded converted file
```

---

## 📝 Summary

| Platform | Command | Time |
|----------|---------|------|
| macOS | `brew install libredwg` | ~2 min |
| Ubuntu | `sudo apt-get install libredwg-dev` | ~1 min |
| Fedora | `sudo dnf install libredwg` | ~1 min |
| Windows | Use WSL or download binaries | ~5 min |

After installation, DWG files will be **automatically converted** without any user intervention!

---

## ✨ Supported DWG Versions

LibreDWG supports:
- AutoCAD R9 to R2018 (DWG versions AC1004 to AC1032)
- Most common CAD software that exports DWG
- Industry-standard DWG format

For best compatibility, export from AutoCAD as **DWG 2013** format.
