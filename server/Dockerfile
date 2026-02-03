# Metriz Server: Node.js + Python (DWG/DXF QTO)
# Single image for Railway: Node main process + Python child process (dwg_parser)
# Railway auto-detects Dockerfile when present in the service root.

FROM node:20-slim

# Install Python 3 and pip (DWG parser runs as child process)
# Optional: libredwg-tools provides dwg2dxf for .dwg → .dxf (may not be in all distros)
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
    && (apt-get install -y --no-install-recommends libredwg-tools || true) \
    && rm -rf /var/lib/apt/lists/*

# Ensure python3 is on PATH and usable
RUN ln -sf /usr/bin/python3 /usr/bin/python

WORKDIR /app

# Install Python dependencies for dwg_parser (ezdxf, etc.)
COPY python/requirements.txt python/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages -r python/requirements.txt

# Install Node.js dependencies
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile

# Copy application source
COPY . .

# Build TypeScript
RUN npm run build

# Create dir for uploads (multer temp files, etc.)
RUN mkdir -p uploads

# Railway sets PORT; server reads process.env.PORT
EXPOSE 16004

ENV NODE_ENV=production

# Start compiled server (build/server.js)
CMD ["npm", "run", "start:prod"]
