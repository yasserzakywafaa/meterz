# Getting Started with Metriz QTO

## Quick Start

1.  **Install Dependencies**:
    Navigate to `server/` and run:

    ```bash
    yarn install
    pip3 install -r python/dwg-parser/requirements.txt
    ```

2.  **Run Server**:

    ```bash
    npm run start:watch
    ```

3.  **Test**:
    Use the Metriz frontend or Postman to upload a DWG/DXF file to the QTO endpoint.

## Docker

The `Dockerfile` in `server/` handles the setup of both Node.js and Python environments.
