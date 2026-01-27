# Multi-stage Docker build for Metriz Server with DWG QTO support
FROM python:3.11-slim as python-base

# Install Python dependencies
WORKDIR /app/python
COPY python/dwg-parser/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Node.js stage
FROM node:18-slim

# Install Python and system dependencies in Node image
# LibreDWG is recommended for DWG conversion, but might be complex to install in slim.
# We install python3 and pip to run the parser.
RUN apt-get update && apt-get install -y \
    python3 \
    python3-pip \
    && rm -rf /var/lib/apt/lists/*

# Copy Python dependencies from python-base
COPY --from=python-base /usr/local/lib/python3.11/site-packages /usr/local/lib/python3.11/site-packages

# Set working directory
WORKDIR /app

# Copy package files
COPY package.json yarn.lock ./

# Install Node.js dependencies
RUN yarn install --frozen-lockfile

# Copy application files
COPY . .

# Build the TypeScript application
RUN npm run build

# Create necessary directories
RUN mkdir -p uploads

# Expose port
EXPOSE 3000

# Start the application
CMD ["npm", "run", "start:prod"]
