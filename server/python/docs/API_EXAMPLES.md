# API Integration Examples

This guide shows how to integrate the DWG QTO API into various applications.

## 🌐 REST API Reference

Base URL: `http://localhost:3000`

### Endpoints

#### 1. Upload DWG/DXF File
```
POST /api/upload
```

**Request:**
- Content-Type: `multipart/form-data`
- Body: `dwgFile` (file field)

**Response:**
```json
{
  "success": true,
  "filename": "project.dwg",
  "qto": {
    "summary": {
      "concrete": { "volume_m3": 45.30, "weight_tonnes": 108.72 },
      "steel": { "weight_tonnes": 1.11, "length_m": 1250.40 }
    }
  },
  "boq": {
    "items": [...]
  }
}
```

#### 2. Health Check
```
GET /api/health
```

**Response:**
```json
{
  "status": "ok",
  "service": "DWG QTO API",
  "version": "1.0.0"
}
```

---

## 📝 Integration Examples

### JavaScript (Browser)

```javascript
// HTML Form
<form id="uploadForm">
  <input type="file" id="dwgFile" accept=".dwg,.dxf" />
  <button type="submit">Upload</button>
</form>

<script>
document.getElementById('uploadForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const fileInput = document.getElementById('dwgFile');
  const file = fileInput.files[0];
  
  if (!file) {
    alert('Please select a file');
    return;
  }
  
  const formData = new FormData();
  formData.append('dwgFile', file);
  
  try {
    const response = await fetch('http://localhost:3000/api/upload', {
      method: 'POST',
      body: formData
    });
    
    const result = await response.json();
    
    if (result.success) {
      console.log('Concrete Volume:', result.qto.summary.concrete.volume_m3, 'm³');
      console.log('Steel Weight:', result.qto.summary.steel.weight_tonnes, 'tonnes');
      
      // Display BOQ
      result.boq.items.forEach(item => {
        console.log(`${item.item_no}: ${item.description} - ${item.quantity} ${item.unit}`);
      });
    } else {
      alert('Error: ' + result.error);
    }
    
  } catch (error) {
    console.error('Upload failed:', error);
    alert('Failed to upload file');
  }
});
</script>
```

### Node.js

```javascript
const fs = require('fs');
const FormData = require('form-data');
const axios = require('axios');

async function uploadDWG(filePath) {
  const form = new FormData();
  form.append('dwgFile', fs.createReadStream(filePath));
  
  try {
    const response = await axios.post('http://localhost:3000/api/upload', form, {
      headers: form.getHeaders()
    });
    
    const { qto, boq } = response.data;
    
    console.log('QTO Results:');
    console.log('- Concrete:', qto.summary.concrete.volume_m3, 'm³');
    console.log('- Steel:', qto.summary.steel.weight_tonnes, 'tonnes');
    
    console.log('\nBOQ Items:');
    boq.items.forEach(item => {
      console.log(`${item.item_no}. ${item.description}: ${item.quantity} ${item.unit}`);
    });
    
    return response.data;
    
  } catch (error) {
    console.error('Error:', error.message);
    throw error;
  }
}

// Usage
uploadDWG('./test.dwg')
  .then(result => console.log('Success'))
  .catch(err => console.error('Failed:', err));
```

### Python

```python
import requests

def upload_dwg(file_path):
    """Upload DWG file and get QTO results"""
    
    url = 'http://localhost:3000/api/upload'
    
    with open(file_path, 'rb') as f:
        files = {'dwgFile': f}
        response = requests.post(url, files=files)
    
    if response.status_code == 200:
        result = response.json()
        
        if result['success']:
            qto = result['qto']['summary']
            
            print('QTO Results:')
            print(f"Concrete: {qto['concrete']['volume_m3']} m³")
            print(f"Steel: {qto['steel']['weight_tonnes']} tonnes")
            
            print('\nBOQ Items:')
            for item in result['boq']['items']:
                print(f"{item['item_no']}. {item['description']}: "
                      f"{item['quantity']} {item['unit']}")
            
            return result
        else:
            print(f"Error: {result['error']}")
            return None
    else:
        print(f"HTTP Error: {response.status_code}")
        return None

# Usage
result = upload_dwg('project.dwg')
```

### cURL

```bash
# Upload file
curl -X POST http://localhost:3000/api/upload \
  -F "dwgFile=@/path/to/project.dwg" \
  -o result.json

# Pretty print results
cat result.json | jq '.'

# Extract specific values
cat result.json | jq '.qto.summary.concrete.volume_m3'
cat result.json | jq '.qto.summary.steel.weight_tonnes'
```

### PHP

```php
<?php

function uploadDWG($filePath) {
    $url = 'http://localhost:3000/api/upload';
    
    $file = new CURLFile($filePath);
    $postData = ['dwgFile' => $file];
    
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_POST, 1);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $postData);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    
    if ($httpCode === 200) {
        $result = json_decode($response, true);
        
        if ($result['success']) {
            $qto = $result['qto']['summary'];
            
            echo "QTO Results:\n";
            echo "Concrete: " . $qto['concrete']['volume_m3'] . " m³\n";
            echo "Steel: " . $qto['steel']['weight_tonnes'] . " tonnes\n";
            
            echo "\nBOQ Items:\n";
            foreach ($result['boq']['items'] as $item) {
                echo $item['item_no'] . ". " . $item['description'] . 
                     ": " . $item['quantity'] . " " . $item['unit'] . "\n";
            }
            
            return $result;
        }
    }
    
    return null;
}

// Usage
$result = uploadDWG('project.dwg');
?>
```

### C# (.NET)

```csharp
using System;
using System.IO;
using System.Net.Http;
using System.Threading.Tasks;
using Newtonsoft.Json;

public class DWGQTOClient
{
    private readonly HttpClient _client;
    private const string API_URL = "http://localhost:3000";
    
    public DWGQTOClient()
    {
        _client = new HttpClient();
    }
    
    public async Task<QTOResult> UploadDWG(string filePath)
    {
        using (var content = new MultipartFormDataContent())
        {
            var fileStream = File.OpenRead(filePath);
            var fileContent = new StreamContent(fileStream);
            content.Add(fileContent, "dwgFile", Path.GetFileName(filePath));
            
            var response = await _client.PostAsync($"{API_URL}/api/upload", content);
            
            if (response.IsSuccessStatusCode)
            {
                var json = await response.Content.ReadAsStringAsync();
                var result = JsonConvert.DeserializeObject<QTOResult>(json);
                
                Console.WriteLine("QTO Results:");
                Console.WriteLine($"Concrete: {result.QTO.Summary.Concrete.Volume_m3} m³");
                Console.WriteLine($"Steel: {result.QTO.Summary.Steel.Weight_tonnes} tonnes");
                
                return result;
            }
            
            throw new Exception($"API Error: {response.StatusCode}");
        }
    }
}

// Usage
var client = new DWGQTOClient();
var result = await client.UploadDWG("project.dwg");
```

### React Component

```jsx
import React, { useState } from 'react';
import axios from 'axios';

function DWGUploader() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  
  const handleFileChange = (e) => {
    setFile(e.target.files[0]);
    setError(null);
  };
  
  const handleUpload = async () => {
    if (!file) {
      setError('Please select a file');
      return;
    }
    
    setLoading(true);
    setError(null);
    
    const formData = new FormData();
    formData.append('dwgFile', file);
    
    try {
      const response = await axios.post('http://localhost:3000/api/upload', formData);
      
      if (response.data.success) {
        setResults(response.data);
      } else {
        setError(response.data.error);
      }
    } catch (err) {
      setError('Failed to upload file: ' + err.message);
    } finally {
      setLoading(false);
    }
  };
  
  return (
    <div className="dwg-uploader">
      <input 
        type="file" 
        accept=".dwg,.dxf" 
        onChange={handleFileChange}
        disabled={loading}
      />
      
      <button onClick={handleUpload} disabled={loading}>
        {loading ? 'Processing...' : 'Upload'}
      </button>
      
      {error && <div className="error">{error}</div>}
      
      {results && (
        <div className="results">
          <h3>QTO Results</h3>
          <p>Concrete: {results.qto.summary.concrete.volume_m3} m³</p>
          <p>Steel: {results.qto.summary.steel.weight_tonnes} tonnes</p>
          
          <h3>BOQ Items</h3>
          <ul>
            {results.boq.items.map((item, idx) => (
              <li key={idx}>
                {item.item_no}. {item.description}: {item.quantity} {item.unit}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default DWGUploader;
```

---

## 🔄 Batch Processing Example

```javascript
const fs = require('fs').promises;
const path = require('path');
const axios = require('axios');
const FormData = require('form-data');

async function processBatch(directoryPath) {
  const files = await fs.readdir(directoryPath);
  const dwgFiles = files.filter(f => 
    f.endsWith('.dwg') || f.endsWith('.dxf')
  );
  
  console.log(`Found ${dwgFiles.length} files to process`);
  
  const results = [];
  
  for (const file of dwgFiles) {
    console.log(`Processing: ${file}`);
    
    try {
      const filePath = path.join(directoryPath, file);
      const form = new FormData();
      form.append('dwgFile', await fs.readFile(filePath), file);
      
      const response = await axios.post(
        'http://localhost:3000/api/upload',
        form,
        { headers: form.getHeaders() }
      );
      
      results.push({
        file: file,
        success: true,
        data: response.data
      });
      
      console.log(`✓ ${file} processed successfully`);
      
    } catch (error) {
      results.push({
        file: file,
        success: false,
        error: error.message
      });
      
      console.error(`✗ ${file} failed: ${error.message}`);
    }
  }
  
  // Save batch results
  await fs.writeFile(
    'batch-results.json',
    JSON.stringify(results, null, 2)
  );
  
  console.log('\nBatch processing complete!');
  console.log(`Successful: ${results.filter(r => r.success).length}`);
  console.log(`Failed: ${results.filter(r => !r.success).length}`);
  
  return results;
}

// Usage
processBatch('./dwg-files/');
```

---

## 🔐 Authentication Example (Future Enhancement)

```javascript
// With API Key
const response = await fetch('http://localhost:3000/api/upload', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer YOUR_API_KEY'
  },
  body: formData
});

// With JWT Token
const response = await fetch('http://localhost:3000/api/upload', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${jwtToken}`
  },
  body: formData
});
```

---

## 📊 Webhook Notification Example (Future Enhancement)

```javascript
// Configure webhook in request
const response = await fetch('http://localhost:3000/api/upload', {
  method: 'POST',
  headers: {
    'X-Webhook-URL': 'https://your-app.com/webhook/qto-complete'
  },
  body: formData
});

// Your webhook endpoint receives:
// POST https://your-app.com/webhook/qto-complete
{
  "event": "qto_complete",
  "filename": "project.dwg",
  "qto": { ... },
  "boq": { ... },
  "timestamp": "2026-01-26T12:00:00Z"
}
```

---

## 🧪 Testing API

```bash
# Health check
curl http://localhost:3000/api/health

# Upload and save response
curl -X POST http://localhost:3000/api/upload \
  -F "dwgFile=@test.dwg" \
  -o response.json

# Check if successful
cat response.json | jq '.success'

# Extract quantities
cat response.json | jq '.qto.summary'
```

---

## 📚 Additional Resources

- Full API documentation in Postman: [Import Collection]
- Sample DWG files: `./test-files/`
- Error codes reference: `./docs/ERROR_CODES.md`
