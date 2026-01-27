# DWG QTO System - Quick Start Guide

## 🚀 What This Does

Automatically extracts **Steel** and **Concrete** quantities from DWG/DXF files for Bill of Quantities (BOQ) generation in construction tendering.

## ⚡ Quick Start

### Method 1: Automated Setup (Recommended)

**Linux/Mac:**
```bash
./setup.sh
cd nodejs-api
npm start
```

**Windows:**
```cmd
setup.bat
cd nodejs-api
npm start
```

Then open: **http://localhost:3000**

### Method 2: Manual Setup

**Step 1: Install Python Dependencies**
```bash
cd python-parser
pip3 install -r requirements.txt
```

**Step 2: Install Node.js Dependencies**
```bash
cd nodejs-api
npm install
```

**Step 3: Start Server**
```bash
npm start
```

Open: **http://localhost:3000**

### Method 3: Command Line Only

```bash
cd python-parser
pip3 install -r requirements.txt
python3 dwg_parser.py /path/to/your/file.dwg
```

## 📊 What You Get

The system automatically calculates:

**Concrete:**
- Volume (m³)
- Weight (tonnes)
- Area (m²)

**Steel:**
- Length (m)
- Weight (kg/tonnes)

**BOQ:**
- Structured bill of quantities
- Ready for tendering process

## 🎯 How to Use

1. **Upload** your DWG/DXF file via web interface or API
2. **Wait** for automatic processing (few seconds)
3. **Download** QTO results and BOQ as JSON
4. **Use** the quantities in your tendering process

## 🔧 Customization

Edit `config.json` to customize:
- Layer naming patterns
- Material properties (density, thickness)
- Calculation rules

Edit `python-parser/dwg_parser.py` to:
- Add new material types
- Modify calculation logic
- Enhance detection algorithms

## 📝 Integration

Use the REST API:
```bash
curl -X POST http://localhost:3000/api/upload \
  -F "dwgFile=@project.dwg"
```

See `docs/API_EXAMPLES.md` for integration in:
- JavaScript/Node.js
- Python
- PHP
- C#
- React

## ⚠️ Important Notes

This is a **proof of concept** with simplified assumptions:
- Concrete thickness: 200mm default
- Steel rebar: 12mm diameter default
- Best results with proper layer naming (e.g., "CONC-WALL", "STEEL-BEAM")

## 📚 Documentation

- **README.md** - Complete installation guide
- **docs/DEVELOPMENT.md** - How to extend the system
- **docs/API_EXAMPLES.md** - Integration examples

## 🆘 Troubleshooting

**Can't install Python packages?**
```bash
pip3 install --user -r requirements.txt
```

**Can't install Node packages?**
```bash
npm install --legacy-peer-deps
```

**Server won't start?**
- Check port 3000 is available
- Verify Python 3 is in PATH
- Check Node.js version (need 14+)

## 🎉 Success!

Once running, you can:
1. Drag-drop DWG files into the web interface
2. Get instant QTO calculations
3. Download BOQ for tendering
4. Integrate into your existing workflow

---

**Need help?** Check the full README.md or docs/ folder for detailed guides.
