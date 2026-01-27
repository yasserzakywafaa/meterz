# Quick Reference - DWG QTO System

## 🚀 Fastest Way to Start

```bash
# 1. Run automated setup
./setup.sh        # Linux/Mac
setup.bat         # Windows

# 2. Start server
cd nodejs-api
npm start

# 3. Open browser
http://localhost:3000

# 4. Upload DWG file and get results!
```

---

## 📝 Common Commands

### Start Web Server
```bash
cd nodejs-api
npm start
```

### Process Single File (Command Line)
```bash
cd python-parser
python3 dwg_parser.py /path/to/file.dwg
```

### Upload via API
```bash
curl -X POST http://localhost:3000/api/upload \
  -F "dwgFile=@file.dwg"
```

### Test API with Client
```bash
cd nodejs-api
node test-client.js /path/to/file.dwg
```

---

## 📊 Output Format

### QTO Results
- **Concrete**: Volume (m³), Weight (tonnes), Area (m²)
- **Steel**: Length (m), Weight (kg/tonnes)

### BOQ
- Structured bill of quantities
- Item numbers, descriptions, quantities, units

---

## ⚙️ Quick Customization

### Edit Layer Names
File: `config.json`
```json
{
  "material_detection": {
    "concrete_keywords": ["conc", "slab", "YOUR-LAYER"],
    "steel_keywords": ["steel", "rebar", "YOUR-STEEL"]
  }
}
```

### Edit Material Properties
File: `config.json`
```json
{
  "default_properties": {
    "concrete": {
      "density_kg_m3": 2400,
      "default_thickness_m": 0.2
    }
  }
}
```

---

## 🆘 Quick Fixes

### Port 3000 Already in Use
Edit `nodejs-api/server.js`:
```javascript
const PORT = process.env.PORT || 3001;  // Change to 3001
```

### Python Packages Won't Install
```bash
pip3 install --user -r requirements.txt
```

### Node Packages Won't Install
```bash
npm install --legacy-peer-deps
```

---

## 📁 File Locations

- **Python Parser**: `python-parser/dwg_parser.py`
- **API Server**: `nodejs-api/server.js`
- **Web Interface**: `nodejs-api/public/index.html`
- **Configuration**: `config.json`
- **Test Files**: Put in `test-files/` folder

---

## 📚 Documentation

- `GETTING_STARTED.md` - Step-by-step setup guide
- `README.md` - Complete documentation
- `docs/API_EXAMPLES.md` - Integration code examples
- `docs/DEVELOPMENT.md` - How to extend the system

---

## 🎯 Typical Workflow

1. **Upload** DWG/DXF file
2. System **detects** materials from layer names
3. System **calculates** quantities
4. System **generates** BOQ
5. **Download** JSON results
6. **Use** in tendering process

---

## ✨ Key Features

✓ Fully automated - no manual steps
✓ Programmatic API access
✓ Material auto-detection
✓ Quantity calculations
✓ BOQ generation
✓ Easy to customize
✓ Ready to integrate

---

## 🔗 API Endpoints

- `POST /api/upload` - Upload DWG/DXF file
- `GET /api/health` - Check server status
- `GET /` - Web interface

---

**Quick help?** Check `GETTING_STARTED.md` for detailed instructions.
