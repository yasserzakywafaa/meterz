# Railway Deployment Guide

## 🚂 Deploying Meterz Server on Railway

Railway supports **Docker deployments** which means you can run both Python and Node.js in the same container without needing a full VPS.

---

## ✅ Prerequisites

1. **Railway Account** - Sign up at https://railway.app (free tier available)
2. **GitHub Account** - To push your code
3. **Git installed** - To push code to GitHub

---

## 🚀 Deployment Steps

### Step 1: Push Code to GitHub

```bash
# Initialize git repository (if not already)
cd meterz
git init

# Create .gitignore (already included)
# This prevents uploading node_modules, uploads, etc.

# Add all files
git add .

# Commit
git commit -m "Initial commit - Meterz"

# Create repository on GitHub (via web interface)
# Then push:
git remote add origin https://github.com/YOUR_USERNAME/meterz.git
git branch -M main
git push -u origin main
```

### Step 2: Deploy on Railway

**Option A: Via Railway Dashboard (Easiest)**

1. Go to https://railway.app
2. Click **"New Project"**
3. Select **"Deploy from GitHub repo"**
4. Choose your `meterz` repository
5. Railway will automatically:
   - Detect the `Dockerfile`
   - Build Docker image with Python + Node.js + LibreDWG
   - Deploy the container
   - Assign a public URL

**Option B: Via Railway CLI**

```bash
# Install Railway CLI
npm install -g @railway/cli

# Login
railway login

# Initialize project
railway init

# Deploy
railway up
```

### Step 3: Configure Environment Variables (Optional)

In Railway dashboard:

1. Go to your project
2. Click **"Variables"**
3. Add any environment variables if needed:
   - `PORT` - Railway sets this automatically
   - `NODE_ENV` - Set to `production`

### Step 4: Get Your Public URL

Railway automatically provides a public URL like:

```
https://[SERVER_NAME[.up.railway.app
```

---

## 🐳 How Docker Solves the Multi-Language Problem

The project’s `Dockerfile` uses a **multi-stage build**:

1. **Stage 1 (libredwg-builder):** Builds LibreDWG 0.12.5 (including `dwg2dxf`) from source on Debian Bookworm. Debian does not ship LibreDWG in its repos, so we compile it.
2. **Stage 2 (runtime):** `node:22.23.4-bookworm-slim` (digest-pinned; Node 20 is EOL and unpatched) with Python 3, pip, venv, Node app, `dwg2dxf` + `libredwg.so` copied from the builder, Python dependencies installed from `python/requirements.txt`, TypeScript compiled, and the server started via `npm run start:prod`.

**What this means:**

- ✅ Single container has Python + Node.js + LibreDWG (`dwg2dxf`)
- ✅ No need to install anything manually on the host
- ✅ Works on Railway, Heroku, Render, etc.
- ✅ DWG → DXF conversion works in production

---

## 🔍 Testing Your Deployment

Once deployed:

```bash
# Test API health
curl https://api-meterz.yasserzaky.com/api/health

# Upload file(s) (QTO bulk upload)
curl -X POST https://api-meterz.yasserzaky.com/api/v1/qto/bulk-upload \
  -F "dwgFiles=@test.dwg"
```

---

## 🐛 Troubleshooting

### Build Fails

**Check logs in Railway dashboard:**

- Click on deployment
- View build logs
- Common issues:
  - Missing dependencies in Dockerfile
  - Port configuration

### "Module not found" errors

**Solution:** Make sure `package.json` has all dependencies:

```json
{
  "dependencies": {
    "express": "^4.18.2",
    "multer": "^1.4.5-lts.1",
    "cors": "^2.8.5"
  }
}
```

### Python script not found

**Solution:** Check the Python script path in `server/src/services/QtoService.ts`:

```typescript
const pythonScriptPath = path.resolve(__dirname, "../../python/dwg_parser/dwg_parser.py");
```

### LibreDWG not working

**Solution:** Verify Dockerfile installs it:

```dockerfile
RUN apt-get install -y libredwg-dev
```

---

## 🔄 Updating Your Deployment

After making changes:

```bash
# Commit changes
git add .
git commit -m "Update feature"

# Push to GitHub
git push

# Railway automatically redeploys!
```

---

## 📈 Monitoring

Railway provides:

- **Logs** - Real-time application logs
- **Metrics** - CPU, memory, network usage
- **Deployments** - History of all deployments

Access in Railway dashboard → Your Project → Metrics

---

## 🎯 Alternative: Serverless Option

If you want to avoid Docker, you could split the system:

**Architecture:**

```
Railway (Node.js only)
    ↓
API Gateway
    ↓
AWS Lambda (Python parser)
```

**Pros:**

- Node.js on Railway (simpler)
- Python on Lambda (scales automatically)
- Only pay per request

**Cons:**

- More complex setup
- Need AWS account
- Higher latency (cold starts)

---

## 💡 Recommended: Stick with Docker

**Why Docker is best for your case:**

1. ✅ **Simple** - One deployment, one service
2. ✅ **Fast** - No cold starts
3. ✅ **Cheap** - Free tier sufficient
4. ✅ **Portable** - Works on any platform
5. ✅ **Complete** - Includes LibreDWG for DWG conversion

---

## 📝 Quick Deploy Checklist

- [ ] Code pushed to GitHub
- [ ] Railway project created
- [ ] Connected to GitHub repo
- [ ] Dockerfile detected by Railway
- [ ] Build completed successfully
- [ ] Public URL assigned
- [ ] Health check passes: `/api/health`
- [ ] File upload works: Upload test DWG
- [ ] QTO results returned correctly

---

## 🆘 Need Help?

**Railway Support:**

- Discord: https://discord.gg/railway
- Docs: https://docs.railway.app

**Project Issues:**

- Check Railway logs
- Test locally with Docker first: `docker build -t meterz-server .` (from the `server/` directory)
- Verify environment variables

---

## ✨ Success!

Once deployed, your users can:

1. Visit your Railway URL
2. Upload DWG files
3. Get automatic QTO results
4. **No manual installation needed!**

The beauty of Docker: Everything your app needs is packaged together! 🎉
