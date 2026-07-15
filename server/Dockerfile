# Meterz Server: Node.js + Python (DWG/DXF QTO)
# Single image for Railway: Node main process + Python child process (dwg_parser)
# Railway auto-detects Dockerfile when present in the service root.

# -----------------------------------------------------------------------------
# Stage 1: Build LibreDWG (dwg2dxf) from source.
# Debian does not ship libredwg in its repos, so we build it.
# Same base as node:20-slim (Debian Bookworm) for glibc compatibility.
# -----------------------------------------------------------------------------
FROM debian:bookworm-slim AS libredwg-builder
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    cmake \
    git \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build
# Shallow clone; Debian does not ship LibreDWG, so we build from source.
# jsmn is required (git submodule) for JSON support.
ARG LIBREDWG_TAG=0.12.5
RUN git clone --depth 1 --branch "${LIBREDWG_TAG}" \
    https://github.com/LibreDWG/libredwg.git . \
    && git submodule update --init --recursive

RUN mkdir build && cd build && cmake .. && make -j$(nproc) && make install

# -----------------------------------------------------------------------------
# Stage 2: Runtime image with Node, Python, and dwg2dxf
# -----------------------------------------------------------------------------
FROM node:20-slim

# Install Python 3 and pip (DWG parser runs as child process)
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
    && rm -rf /var/lib/apt/lists/*

# Copy LibreDWG from builder. CMake only installs the library; executables stay in build dir.
COPY --from=libredwg-builder /build/build/dwg2dxf /usr/local/bin/dwg2dxf
COPY --from=libredwg-builder /usr/local/lib/libredwg.so* /usr/local/lib/
RUN ldconfig

# Ensure python3 is on PATH and usable
RUN ln -sf /usr/bin/python3 /usr/bin/python

WORKDIR /app

# Install Python dependencies for dwg_parser (ezdxf, etc.)
COPY python/requirements.txt python/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages -r python/requirements.txt

# Install Node.js dependencies (GitHub Packages auth for @yasserzakywafaa scope)
ARG GITHUB_PACKAGES_TOKEN
ENV GITHUB_PACKAGES_TOKEN=${GITHUB_PACKAGES_TOKEN}

COPY package.json yarn.lock .npmrc ./
RUN yarn install --frozen-lockfile

# Copy application source
COPY . .

# Build TypeScript
RUN npm run build

# Clear the registry token so it does not persist in the runtime image
ENV GITHUB_PACKAGES_TOKEN=

# Create dir for uploads (multer temp files, etc.)
RUN mkdir -p uploads

# Railway sets PORT; server reads process.env.PORT
EXPOSE 16004

ENV NODE_ENV=production

# Start compiled server (build/server.js)
CMD ["npm", "run", "start:prod"]
