# Railway Deployment Guide

## 🚂 Deploying DWG QTO System on Railway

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
cd dwg-qto-poc
git init

# Create .gitignore (already included)
# This prevents uploading node_modules, uploads, etc.

# Add all files
git add .

# Commit
git commit -m "Initial commit - DWG QTO System"

# Create repository on GitHub (via web interface)
# Then push:
git remote add origin https://github.com/YOUR_USERNAME/dwg-qto-poc.git
git branch -M main
git push -u origin main
```

### Step 2: Deploy on Railway

**Option A: Via Railway Dashboard (Easiest)**

1. Go to https://railway.app
2. Click **"New Project"**
3. Select **"Deploy from GitHub repo"**
4. Choose your `dwg-qto-poc` repository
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
https://your-app-name.up.railway.app
```

---

## 🐳 How Docker Solves the Multi-Language Problem

The `Dockerfile` I created:

```dockerfile
# Stage 1: Install Python + LibreDWG
FROM python:3.11-slim
RUN apt-get install libredwg-dev

# Stage 2: Add Node.js
FROM node:18-slim
COPY --from=stage1 /python /python
COPY --from=stage1 /libredwg /libredwg

# Result: One container with BOTH languages!
```

**What this means:**
- ✅ Single container has Python + Node.js + LibreDWG
- ✅ No need to install anything manually
- ✅ Works on Railway, Heroku, Render, etc.
- ✅ Consistent environment everywhere

---

## 📊 Railway Pricing

**Free Tier:**
- $5 credit/month
- Enough for ~100-500 hours of uptime
- Good for testing/low-traffic

**Pro Plan:**
- $20/month
- More resources
- Custom domains
- Better performance

**For DWG QTO:**
- Processing is fast (seconds per file)
- Low memory usage
- Free tier should be fine for moderate use

---

## 🔍 Testing Your Deployment

Once deployed:

```bash
# Test API health
curl https://your-app.up.railway.app/api/health

# Upload a file
curl -X POST https://your-app.up.railway.app/api/upload \
  -F "dwgFile=@test.dwg"
```

Or visit the web interface:
```
https://your-app.up.railway.app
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

**Solution:** Check paths in `server.js`:
```javascript
const pythonScript = path.join(__dirname, '../python-parser/dwg_parser.py');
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
- Test locally with Docker first: `docker build -t dwg-qto .`
- Verify environment variables

---

## ✨ Success!

Once deployed, your users can:
1. Visit your Railway URL
2. Upload DWG files
3. Get automatic QTO results
4. **No manual installation needed!**

The beauty of Docker: Everything your app needs is packaged together! 🎉
