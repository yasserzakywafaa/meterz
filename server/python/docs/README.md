# Metriz DWG QTO Module

This module provides automated extraction of Steel and Concrete quantities from DWG/DXF files for the Metriz application. It uses a Python script (`dwg_parser.py`) invoked by the Node.js server.

## 📂 Structure

The module is integrated into the Metriz Server structure:

- **Python Parser**: `server/python/dwg-parser/`
  - `dwg_parser.py`: The core logic using `ezdxf`.
  - `requirements.txt`: Python dependencies.
- **Node.js Integration**: `server/src/services/QtoService.ts`
  - Handles file uploads.
  - Spawns the Python process.
  - Parses the JSON output.

## 🚀 Setup & Installation

The Python environment is managed as part of the Metriz Server setup.

### 1. Prerequisites

- **Python 3.11+** installed on your system.
- **Node.js 18+** (for the server).

### 2. Install Dependencies

In the `server` directory:

```bash
# Install Node.js dependencies
yarn install

# Install Python dependencies
pip3 install -r python/dwg-parser/requirements.txt
```

*Note: In production (Docker), these are handled automatically.*

## 🐳 Docker Support

The `server/Dockerfile` is configured to build the Metriz Server with full Python support.

```bash
# Build the image from server directory
docker build -t metriz-server .
```

It uses a multi-stage build to ensure both Node.js and Python environments are correctly set up.

## 🎮 Usage

The QTO functionality is exposed via the Metriz API.

1.  **Start the Server**:
    ```bash
    npm run start:watch
    ```

2.  **Upload a File**:
    POST to `/api/dashboard/qto-demo/upload` with `dwgFile` (multipart/form-data).

## 🛠️ Development

- The Python script expects a file path as the first argument.
- It outputs a JSON file (`_qto.json`) in the same directory.
- `QtoService` reads this JSON and transforms it for the frontend.
