# Development & Extension Guide

This document explains how to extend and customize the DWG QTO system.

## 🏗️ System Architecture

### Flow Diagram
```
User Upload
    ↓
Node.js API (Express)
    ↓
Python Parser (ezdxf)
    ↓
Entity Extraction
    ↓
Material Detection (Rule-based)
    ↓
Quantity Calculation
    ↓
JSON Output → BOQ Generation
```

## 🔧 Key Extension Points

### 1. Adding New Material Types

**Location:** `server/python/dwg_parser/dwg_parser.py`

```python
# Add new material categories
ALUMINUM_KEYWORDS = ['aluminum', 'alu', 'al']
TIMBER_KEYWORDS = ['wood', 'timber', 'lumber']

def detect_material_from_layer(self, layer_name: str) -> str:
    layer_lower = layer_name.lower()
    
    # Add your new materials
    for keyword in self.ALUMINUM_KEYWORDS:
        if keyword in layer_lower:
            return 'aluminum'
    
    # ... existing code
```

### 2. Custom Calculation Rules

**Location:** `server/python/dwg_parser/dwg_parser.py`

```python
def calculate_custom_element(self, entity, material):
    """Add custom calculation logic"""
    
    # Example: Detect and calculate wall volume with openings
    if entity.dxftype() == 'LWPOLYLINE' and material == 'concrete':
        base_area = self.calculate_polyline_area(entity)
        
        # Detect openings (windows, doors)
        openings_area = self.detect_openings(entity)
        
        # Calculate net area
        net_area = base_area - openings_area
        
        # Get thickness from layer name or use default
        thickness = self.extract_thickness_from_layer(entity.dxf.layer)
        
        volume = net_area * thickness
        return volume
    
    return 0
```

### 3. Machine Learning Integration

**New File:** `server/python/dwg_parser/ml_detector.py`

```python
import pickle
from sklearn.ensemble import RandomForestClassifier
import numpy as np

class MLMaterialDetector:
    """ML-based material detection for ambiguous cases"""
    
    def __init__(self, model_path='models/material_classifier.pkl'):
        self.model = pickle.load(open(model_path, 'rb'))
    
    def extract_features(self, entity, layer_name):
        """Extract features from entity for ML prediction"""
        features = {
            'entity_type': self.encode_entity_type(entity.dxftype()),
            'layer_name_length': len(layer_name),
            'has_concrete_keyword': any(kw in layer_name.lower() 
                                       for kw in ['conc', 'slab']),
            'has_steel_keyword': any(kw in layer_name.lower() 
                                    for kw in ['steel', 'rebar']),
            'line_count': self.count_lines(entity),
            'area': self.calculate_area(entity),
            # Add more features...
        }
        return np.array(list(features.values())).reshape(1, -1)
    
    def predict_material(self, entity, layer_name):
        """Predict material using ML model"""
        features = self.extract_features(entity, layer_name)
        prediction = self.model.predict(features)[0]
        confidence = self.model.predict_proba(features).max()
        
        return {
            'material': prediction,
            'confidence': confidence
        }
```

### 4. Advanced Geometry Processing

**Enhancement:** `server/python/dwg_parser/dwg_parser.py`

```python
def process_3d_solid(self, entity):
    """Process 3D solid entities for accurate volume"""
    try:
        # For 3D solids in DWG/DXF
        if hasattr(entity, 'get_mass_properties'):
            props = entity.get_mass_properties()
            volume = props['volume']
            return volume
        
        # Alternative: Convert to mesh and calculate
        mesh = entity.to_mesh()
        volume = self.calculate_mesh_volume(mesh)
        return volume
        
    except Exception as e:
        print(f"Warning: Could not process 3D solid: {e}")
        return 0

def calculate_mesh_volume(self, mesh):
    """Calculate volume from mesh using divergence theorem"""
    volume = 0
    for face in mesh.faces:
        v1, v2, v3 = face
        volume += self.signed_volume_of_triangle(v1, v2, v3)
    return abs(volume)
```

### 5. Custom Layer Standards

**New File:** `server/python/dwg_parser/layer_standards.py`

```python
class LayerStandard:
    """Define custom layer naming standards"""
    
    # AIA Standard
    AIA = {
        'concrete': ['A-WALL', 'A-SLAB', 'S-CONC'],
        'steel': ['S-BEAM', 'S-COLS', 'S-STIF']
    }
    
    # ISO 13567 Standard
    ISO = {
        'concrete': ['E-WALL-CONC', 'E-SLAB-CONC'],
        'steel': ['E-FRAM-STEE', 'E-REIN-STEE']
    }
    
    # Custom Company Standard
    CUSTOM = {
        'concrete': ['CONC', 'WALL', 'SLAB', 'FOUN'],
        'steel': ['REBAR', 'STEEL', 'BEAM', 'COL']
    }
    
    @staticmethod
    def detect_with_standard(layer_name, standard='AIA'):
        """Detect material using specified standard"""
        standards = {
            'AIA': LayerStandard.AIA,
            'ISO': LayerStandard.ISO,
            'CUSTOM': LayerStandard.CUSTOM
        }
        
        std = standards.get(standard, LayerStandard.AIA)
        
        for material, patterns in std.items():
            if any(pattern in layer_name.upper() for pattern in patterns):
                return material
        
        return 'unknown'
```

### 6. Add Database Storage

**New File:** `server/src/services/database.ts`

```javascript
const sqlite3 = require('sqlite3').verbose();

class QTODatabase {
  constructor(dbPath = 'qto_history.db') {
    this.db = new sqlite3.Database(dbPath);
    this.initDatabase();
  }
  
  initDatabase() {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        filename TEXT NOT NULL,
        upload_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        concrete_volume REAL,
        steel_weight REAL,
        qto_data TEXT,
        boq_data TEXT
      )
    `);
  }
  
  async saveProject(data) {
    return new Promise((resolve, reject) => {
      const stmt = this.db.prepare(`
        INSERT INTO projects (filename, concrete_volume, steel_weight, qto_data, boq_data)
        VALUES (?, ?, ?, ?, ?)
      `);
      
      stmt.run(
        data.filename,
        data.qto.summary.concrete.volume_m3,
        data.qto.summary.steel.weight_tonnes,
        JSON.stringify(data.qto),
        JSON.stringify(data.boq),
        function(err) {
          if (err) reject(err);
          else resolve(this.lastID);
        }
      );
      
      stmt.finalize();
    });
  }
  
  async getProjectHistory(limit = 10) {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM projects ORDER BY upload_date DESC LIMIT ?',
        [limit],
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        }
      );
    });
  }
}

module.exports = QTODatabase;
```

### 7. Add Email Notifications

**Enhancement:** `server/src/server.ts`

```javascript
const nodemailer = require('nodemailer');

// Configure email transporter
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD
  }
});

async function sendQTOReport(email, data) {
  const mailOptions = {
    from: process.env.EMAIL_USER,
    to: email,
    subject: `QTO Report: ${data.filename}`,
    html: `
      <h2>Quantity Takeoff Report</h2>
      <h3>Concrete</h3>
      <p>Volume: ${data.qto.summary.concrete.volume_m3} m³</p>
      <p>Weight: ${data.qto.summary.concrete.weight_tonnes} tonnes</p>
      
      <h3>Steel</h3>
      <p>Weight: ${data.qto.summary.steel.weight_tonnes} tonnes</p>
      <p>Length: ${data.qto.summary.steel.length_m} m</p>
    `,
    attachments: [
      {
        filename: 'qto-report.json',
        content: JSON.stringify(data, null, 2)
      }
    ]
  };
  
  await transporter.sendMail(mailOptions);
}
```

### 8. Add Excel Export

**New File:** `server/src/services/BoqExportService.ts`

```javascript
const ExcelJS = require('exceljs');

async function generateExcelBOQ(boqData, qtoData) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('BOQ');
  
  // Add header
  worksheet.addRow(['Bill of Quantities']);
  worksheet.addRow([`Project: ${boqData.project_name}`]);
  worksheet.addRow([`Date: ${boqData.date}`]);
  worksheet.addRow([]);
  
  // Add column headers
  worksheet.addRow(['Item No.', 'Description', 'Quantity', 'Unit', 'Rate', 'Amount', 'Notes']);
  
  // Style header row
  const headerRow = worksheet.lastRow;
  headerRow.font = { bold: true };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF4472C4' }
  };
  
  // Add data rows
  boqData.items.forEach(item => {
    worksheet.addRow([
      item.item_no,
      item.description,
      item.quantity,
      item.unit,
      item.rate || 0,
      item.amount || 0,
      item.notes
    ]);
  });
  
  // Add totals
  worksheet.addRow([]);
  worksheet.addRow(['', '', '', '', 'Total:', boqData.total_amount]);
  
  // Auto-fit columns
  worksheet.columns.forEach(column => {
    column.width = 15;
  });
  
  return workbook.xlsx.writeBuffer();
}

module.exports = { generateExcelBOQ };
```

## 🧪 Testing Extensions

### Unit Tests

**New File:** `server/python/dwg_parser/test_parser.py`

```python
import unittest
from dwg_parser import DWGQuantityExtractor

class TestDWGParser(unittest.TestCase):
    
    def setUp(self):
        self.parser = DWGQuantityExtractor('test.dxf')
    
    def test_material_detection(self):
        self.assertEqual(
            self.parser.detect_material_from_layer('CONC-WALL'),
            'concrete'
        )
        self.assertEqual(
            self.parser.detect_material_from_layer('STEEL-BEAM'),
            'steel'
        )
    
    def test_area_calculation(self):
        # Create mock polyline
        # ... test area calculation
        pass
    
    def test_volume_calculation(self):
        # Test volume from area and thickness
        pass

if __name__ == '__main__':
    unittest.main()
```

## 📊 Performance Optimization

### 1. Caching Layer Names
```python
@lru_cache(maxsize=1000)
def detect_material_from_layer_cached(self, layer_name: str) -> str:
    # Cached version for repeated layer names
    return self.detect_material_from_layer(layer_name)
```

### 2. Parallel Processing
```python
from multiprocessing import Pool

def process_entities_parallel(self, entities):
    with Pool() as pool:
        results = pool.map(self.process_single_entity, entities)
    return results
```

## 🔐 Security Enhancements

### File Validation
```javascript
const fileType = require('file-type');

async function validateFile(filePath) {
  const type = await fileType.fromFile(filePath);
  
  if (!type || !['dwg', 'dxf'].includes(type.ext)) {
    throw new Error('Invalid file type');
  }
  
  // Check file size
  const stats = await fs.stat(filePath);
  if (stats.size > 50 * 1024 * 1024) {
    throw new Error('File too large');
  }
  
  return true;
}
```

## 📚 Additional Resources

- ezdxf documentation: https://ezdxf.readthedocs.io/
- Express.js guide: https://expressjs.com/
- DWG file format: https://www.opendesign.com/files/guestdownloads/OpenDesign_Specification_for_.dwg_files.pdf

## 🤝 Contributing Guidelines

When extending the system:

1. Follow existing code style
2. Add unit tests for new features
3. Update documentation
4. Consider backward compatibility
5. Add configuration options when possible
6. Log errors appropriately
