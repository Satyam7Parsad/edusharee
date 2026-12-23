const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const querystring = require('querystring');
const cloudinary = require('cloudinary').v2;

const port = process.env.PORT || 3005;

// Cloudinary Configuration (use environment variables; never hardcode secrets)
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

// Admin credentials (change via environment variable)
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
if (!ADMIN_PASSWORD) {
    console.error('WARNING: ADMIN_PASSWORD is not set. Admin login is disabled.');
}

// Analytics and monitoring data
let userStats = {
    totalFiles: 0,
    totalUsers: 0,
    totalDownloads: 0,
    systemHealth: 98,
    activeUsers: 0,
    storageUsed: 0
};
let activityLog = [];
let downloadStats = {};
let activeUserSessions = new Map();
let popularFiles = {};

// Real-time tracking
let visitorData = {
    visitors24h: [],      // Array of visitor timestamps
    todayDownloads: [],   // Array of download timestamps for today
    activeUsers: new Set() // Set of active user IPs/sessions
};

// Clean up old visitor data (runs every minute)
setInterval(() => {
    const now = Date.now();
    const twentyFourHoursAgo = now - (24 * 60 * 60 * 1000);
    const today = new Date().setHours(0, 0, 0, 0);

    // Remove visitors older than 24 hours
    visitorData.visitors24h = visitorData.visitors24h.filter(timestamp => timestamp > twentyFourHoursAgo);

    // Remove downloads not from today
    visitorData.todayDownloads = visitorData.todayDownloads.filter(timestamp => timestamp >= today);

    // Clean up inactive users (inactive for more than 5 minutes)
    const fiveMinutesAgo = now - (5 * 60 * 1000);
    for (let [userId, lastActivity] of activeUserSessions.entries()) {
        if (lastActivity < fiveMinutesAgo) {
            activeUserSessions.delete(userId);
            visitorData.activeUsers.delete(userId);
        }
    }
}, 60000);

// System settings
let systemSettings = {
    allowPublicRegistration: true,
    emailNotifications: false,
    downloadTracking: true
};

const mimeTypes = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.pdf': 'application/pdf'
};

// Create uploads directory if it doesn't exist
const uploadsDir = './uploads';
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir);
}

// Helper function to generate session token
function generateSessionToken() {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
}

// Helper function to parse multipart form data
function parseMultipartForm(req, callback) {
    let body = '';
    req.on('data', chunk => {
        body += chunk.toString();
    });

    req.on('end', () => {
        const boundary = req.headers['content-type'].split('boundary=')[1];
        const parts = body.split('--' + boundary);
        const formData = {};
        const files = {};

        parts.forEach(part => {
            if (part.includes('Content-Disposition')) {
                const nameMatch = part.match(/name="([^"]+)"/);
                const filenameMatch = part.match(/filename="([^"]+)"/);

                if (nameMatch) {
                    const fieldName = nameMatch[1];
                    const content = part.split('\r\n\r\n')[1]?.split('\r\n--')[0];

                    if (filenameMatch && filenameMatch[1]) {
                        files[fieldName] = {
                            filename: filenameMatch[1],
                            content: content
                        };
                    } else {
                        formData[fieldName] = content;
                    }
                }
            }
        });

        callback(formData, files);
    });
}

// Helper functions for analytics
function trackUserVisit(req) {
    const userIP = req.connection.remoteAddress || req.socket.remoteAddress;
    const timestamp = Date.now();

    // Track visitor for 24-hour stats (only once per session)
    if (!activeUserSessions.has(userIP)) {
        visitorData.visitors24h.push(timestamp);
    }

    // Add user to active sessions (expires after 5 minutes)
    activeUserSessions.set(userIP, timestamp);
    visitorData.activeUsers.add(userIP);

    // Clean up old sessions
    const fiveMinutesAgo = timestamp - (5 * 60 * 1000);
    for (let [ip, time] of activeUserSessions.entries()) {
        if (time < fiveMinutesAgo) {
            activeUserSessions.delete(ip);
            visitorData.activeUsers.delete(ip);
        }
    }

    userStats.activeUsers = activeUserSessions.size;
}

function trackDownload(filename) {
    userStats.totalDownloads++;
    // Track download for today's stats
    visitorData.todayDownloads.push(Date.now());

    // Track popular files
    if (!popularFiles[filename]) {
        popularFiles[filename] = 0;
    }
    popularFiles[filename]++;
}

const server = http.createServer((req, res) => {
    const parsedUrl = url.parse(req.url, true);
    const pathname = parsedUrl.pathname;

    // Track user activity (except for admin routes)
    if (!pathname.startsWith('/admin')) {
        trackUserVisit(req);
    }

    // Admin routes
    if (pathname === '/admin') {
        serveAdminLogin(res);
        return;
    }

    if (pathname === '/admin/login' && req.method === 'POST') {
        handleAdminLogin(req, res);
        return;
    }

    if (pathname === '/admin/panel') {
        serveAdminPanel(req, res);
        return;
    }

    if (pathname === '/admin/upload' && req.method === 'POST') {
        handleFileUpload(req, res);
        return;
    }

    if (pathname === '/admin/delete' && req.method === 'POST') {
        handleFileDelete(req, res);
        return;
    }

    if (pathname === '/admin/files') {
        getUploadedFiles(res);
        return;
    }

    if (pathname === '/admin/stats') {
        getSystemStats(res);
        return;
    }

    if (pathname === '/admin/live-stats') {
        getLiveStats(req, res);
        return;
    }

    if (pathname === '/admin/change-password' && req.method === 'POST') {
        handlePasswordChange(req, res);
        return;
    }

    if (pathname === '/admin/analytics') {
        getAnalyticsData(req, res);
        return;
    }

    if (pathname === '/admin/backup' && req.method === 'POST') {
        handleBackupCreate(req, res);
        return;
    }

    // AI Chatbot endpoint to manage app operations
    if (pathname === '/api/chat' && req.method === 'POST') {
        handleChat(req, res);
        return;
    }

    // ===== ADMIN API ENDPOINTS FOR CRUD OPERATIONS =====

    // Projects API
    if (pathname === '/admin/api/projects' && req.method === 'POST') {
        handleAddProject(req, res);
        return;
    }

    if (pathname === '/admin/api/projects' && req.method === 'GET') {
        handleGetProjects(req, res);
        return;
    }

    if (pathname.startsWith('/admin/api/projects/') && req.method === 'DELETE') {
        handleDeleteProject(req, res, pathname);
        return;
    }

    // Questions API
    if (pathname === '/admin/api/questions' && req.method === 'POST') {
        handleAddQuestion(req, res);
        return;
    }

    if (pathname === '/admin/api/questions' && req.method === 'GET') {
        handleGetQuestions(req, res);
        return;
    }

    if (pathname === '/admin/api/questions/delete' && req.method === 'POST') {
        handleDeleteQuestion(req, res);
        return;
    }

    // Events API
    if (pathname === '/admin/api/events' && req.method === 'POST') {
        handleAddEvent(req, res);
        return;
    }

    if (pathname === '/admin/api/events' && req.method === 'GET') {
        handleGetEvents(req, res);
        return;
    }

    if (pathname.startsWith('/admin/api/events/') && req.method === 'DELETE') {
        handleDeleteEvent(req, res, pathname);
        return;
    }

    // Aspire API
    if (pathname === '/admin/api/aspire' && req.method === 'POST') {
        handleAddAspire(req, res);
        return;
    }

    if (pathname === '/admin/api/aspire' && req.method === 'GET') {
        handleGetAspire(req, res);
        return;
    }

    if (pathname.startsWith('/admin/api/aspire/') && req.method === 'DELETE') {
        handleDeleteAspire(req, res, pathname);
        return;
    }

    // UPDATE APIs
    if (pathname.startsWith('/admin/api/projects/') && req.method === 'PUT') {
        handleUpdateProject(req, res, pathname);
        return;
    }

    if (pathname.startsWith('/admin/api/questions/') && req.method === 'PUT') {
        handleUpdateQuestion(req, res, pathname);
        return;
    }

    if (pathname.startsWith('/admin/api/events/') && req.method === 'PUT') {
        handleUpdateEvent(req, res, pathname);
        return;
    }

    if (pathname.startsWith('/admin/api/aspire/') && req.method === 'PUT') {
        handleUpdateAspire(req, res, pathname);
        return;
    }

    if (pathname.startsWith('/admin/delete/') && req.method === 'DELETE') {
        handleFileDeleteAPI(pathname, req, res);
        return;
    }

    // Serve the new admin dashboard - require authentication
    if (pathname === '/admin.html') {
        // Check for admin session
        const cookies = req.headers.cookie;
        const sessionToken = cookies?.split('adminSession=')[1]?.split(';')[0];

        if (!sessionToken || !adminSessions.has(sessionToken)) {
            // No valid session - redirect to admin login
            res.writeHead(302, { 'Location': '/admin' });
            res.end();
            return;
        }

        // Valid session - serve admin dashboard
        fs.readFile('./admin.html', (error, content) => {
            if (error) {
                res.writeHead(404);
                res.end('Admin dashboard not found');
            } else {
                res.writeHead(200, { 'Content-Type': 'text/html' });
                res.end(content);
            }
        });
        return;
    }

    if (pathname.startsWith('/uploads/')) {
        serveUploadedFile(pathname, res);
        return;
    }

    // Regular file serving
    let filePath = '.' + req.url;
    if (filePath === './') {
        filePath = './dashboard.html';
    }

    const extname = String(path.extname(filePath)).toLowerCase();
    const contentType = mimeTypes[extname] || 'application/octet-stream';

    fs.readFile(filePath, (error, content) => {
        if (error) {
            if (error.code === 'ENOENT') {
                res.writeHead(404);
                res.end('File not found');
            } else {
                res.writeHead(500);
                res.end('Server error: ' + error.code);
            }
        } else {
            res.writeHead(200, {
                'Content-Type': contentType,
                'Access-Control-Allow-Origin': '*'
            });
            res.end(content, 'utf-8');
        }
    });
});

// Admin functions
function serveAdminLogin(res) {
    const loginHTML = `
<!DOCTYPE html>
<html>
<head>
    <title>Admin Login - EduHub</title>
    <style>
        body {
            font-family: 'Segoe UI', sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            height: 100vh;
            margin: 0;
            display: flex;
            justify-content: center;
            align-items: center;
        }
        .login-container {
            background: rgba(255, 255, 255, 0.9);
            padding: 40px;
            border-radius: 15px;
            box-shadow: 0 20px 40px rgba(0,0,0,0.1);
            backdrop-filter: blur(10px);
            width: 300px;
        }
        h2 {
            text-align: center;
            color: #333;
            margin-bottom: 30px;
        }
        input {
            width: 100%;
            padding: 15px;
            margin: 10px 0;
            border: 2px solid #ddd;
            border-radius: 8px;
            font-size: 16px;
            box-sizing: border-box;
        }
        button {
            width: 100%;
            padding: 15px;
            background: #4A90E2;
            color: white;
            border: none;
            border-radius: 8px;
            font-size: 16px;
            cursor: pointer;
            margin-top: 10px;
        }
        button:hover { background: #357abd; }
        .back-link {
            text-align: center;
            margin-top: 20px;
        }
        .back-link a {
            color: #4A90E2;
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="login-container">
        <h2>🔐 Admin Access</h2>
        <form action="/admin/login" method="POST">
            <input type="password" name="password" placeholder="Enter admin password" required>
            <button type="submit">Login</button>
        </form>
        <div class="back-link">
            <a href="/">← Back to Portal</a>
        </div>
    </div>
</body>
</html>`;

    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(loginHTML);
}

function handleAdminLogin(req, res) {
    let body = '';
    req.on('data', chunk => {
        body += chunk.toString();
    });

    req.on('end', () => {
        const formData = querystring.parse(body);
        if (formData.password === ADMIN_PASSWORD) {
            const sessionToken = generateSessionToken();
            adminSessions.add(sessionToken);

            res.writeHead(302, {
                'Location': '/admin.html',
                'Set-Cookie': `adminSession=${sessionToken}; Path=/; HttpOnly`
            });
            res.end();
        } else {
            res.writeHead(302, { 'Location': '/admin?error=1' });
            res.end();
        }
    });
}

function serveAdminPanel(req, res) {
    const cookies = req.headers.cookie;
    const sessionToken = cookies?.split('adminSession=')[1]?.split(';')[0];

    if (!sessionToken || !adminSessions.has(sessionToken)) {
        res.writeHead(302, { 'Location': '/admin' });
        res.end();
        return;
    }

    const adminHTML = `
<!DOCTYPE html>
<html>
<head>
    <title>Admin Panel - EduHub</title>
    <style>
        body {
            font-family: 'Segoe UI', sans-serif;
            margin: 0;
            background: #f5f5f5;
        }
        /* Hide any debug or stray content */
        body::before, body::after {
            content: none !important;
        }
        .container::before, .container::after {
            content: none !important;
        }
        /* Ensure clean rendering */
        * {
            box-sizing: border-box;
        }
        html, body {
            overflow-x: hidden;
        }
        .header {
            background: #4A90E2;
            color: white;
            padding: 20px;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .container {
            max-width: 1200px;
            margin: 0 auto;
            padding: 20px;
        }
        .upload-section {
            background: white;
            padding: 30px;
            border-radius: 10px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            margin-bottom: 30px;
        }
        .form-group {
            margin-bottom: 20px;
        }
        label {
            display: block;
            margin-bottom: 8px;
            font-weight: 600;
            color: #333;
        }
        select, input[type="file"] {
            width: 100%;
            padding: 12px;
            border: 2px solid #ddd;
            border-radius: 8px;
            font-size: 16px;
        }
        button {
            background: #4A90E2;
            color: white;
            padding: 12px 24px;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 16px;
        }
        button:hover { background: #357abd; }
        .files-list {
            background: white;
            padding: 30px;
            border-radius: 10px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        .file-item {
            padding: 15px;
            border-bottom: 1px solid #eee;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .back-link a {
            color: white;
            text-decoration: none;
        }
        .file-upload-area {
            border: 2px dashed #4A90E2;
            padding: 40px;
            text-align: center;
            border-radius: 12px;
            margin: 20px 0;
            background: #f8f9ff;
            cursor: pointer;
            transition: all 0.3s ease;
        }
        .file-upload-area:hover {
            background: #e6f3ff;
            border-color: #357abd;
        }
        .file-upload-area h4 {
            margin: 0 0 10px 0;
            color: #4A90E2;
        }
        .file-upload-area p {
            margin: 0;
            color: #666;
        }
        .progress-bar {
            width: 100%;
            height: 10px;
            background: #eee;
            border-radius: 5px;
            margin: 10px 0;
            overflow: hidden;
        }
        .progress-fill {
            height: 100%;
            background: linear-gradient(135deg, #4A90E2 0%, #357abd 100%);
            width: 0%;
            transition: width 0.3s ease;
        }
        .modal {
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.8);
            z-index: 10000;
        }
        .modal-content {
            background: white;
            margin: 5% auto;
            padding: 30px;
        }
        .analytics-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
            gap: 20px;
            margin-bottom: 30px;
        }
        .analytics-card {
            background: white;
            padding: 25px;
            border-radius: 12px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            text-align: center;
            border-left: 4px solid #4A90E2;
        }
        .analytics-card h3 {
            margin: 0 0 10px 0;
            color: #333;
            font-size: 24px;
        }
        .analytics-card .number {
            font-size: 36px;
            font-weight: bold;
            color: #4A90E2;
            margin: 10px 0;
        }
        .analytics-card .label {
            color: #666;
            font-size: 14px;
        }
        .analytics-card.downloads { border-left-color: #28a745; }
        .analytics-card.downloads .number { color: #28a745; }
        .analytics-card.users { border-left-color: #17a2b8; }
        .analytics-card.users .number { color: #17a2b8; }
        .analytics-card.storage { border-left-color: #ffc107; }
        .analytics-card.storage .number { color: #e0a800; }
        .analytics-card.files { border-left-color: #6f42c1; }
        .analytics-card.files .number { color: #6f42c1; }
        .refresh-btn {
            background: #28a745;
            margin-left: 10px;
            padding: 8px 16px;
            font-size: 14px;
        }
        .refresh-btn:hover { background: #218838; }
            border-radius: 12px;
            width: 80%;
            max-width: 600px;
            position: relative;
        }
        .close-modal {
            position: absolute;
            top: 15px;
            right: 20px;
            font-size: 24px;
            cursor: pointer;
            color: #666;
        }
    </style>
</head>
<body>
    <div class="header">
        <h1>📚 EduHub Admin Panel</h1>
        <div class="back-link">
            <a href="/">← Back to Portal</a>
        </div>
    </div>

    <div class="container">
        <!-- Analytics Dashboard -->
        <div class="analytics-section">
            <h2>📊 System Analytics
                <button class="refresh-btn" onclick="refreshAnalytics()">🔄 Refresh</button>
            </h2>
            <div class="analytics-grid" id="analyticsGrid">
                <div class="analytics-card users">
                    <h3>👥</h3>
                    <div class="number" id="activeUsers">0</div>
                    <div class="label">Active Users</div>
                </div>
                <div class="analytics-card downloads">
                    <h3>📥</h3>
                    <div class="number" id="totalDownloads">0</div>
                    <div class="label">Total Downloads</div>
                </div>
                <div class="analytics-card files">
                    <h3>📄</h3>
                    <div class="number" id="totalFiles">0</div>
                    <div class="label">Total Files</div>
                </div>
                <div class="analytics-card storage">
                    <h3>💾</h3>
                    <div class="number" id="storageUsed">0</div>
                    <div class="label">Storage Used (MB)</div>
                </div>
            </div>
        </div>

        <div class="upload-section">
            <h2>📤 Upload Notes</h2>
            <div id="message-area"></div>

            <!-- Modern Drag & Drop Upload Area -->
            <div class="file-upload-area" id="dropZone" onclick="document.getElementById('fileInput').click()">
                <h4>📤 Drag & Drop or Click to Upload</h4>
                <p>Drop PDF files here or click to browse</p>
                <input type="file" id="fileInput" multiple accept=".pdf" style="display: none;" onchange="handleFileUpload(this)">
            </div>

            <form action="/admin/upload" method="POST" enctype="multipart/form-data" id="uploadForm">
                <div class="form-group">
                    <label>Course:</label>
                    <select name="course" required>
                        <option value="bca">BCA</option>
                        <option value="mca">MCA</option>
                        <option value="bba">BBA</option>
                        <option value="mba">MBA</option>
                    </select>
                </div>

                <div class="form-group">
                    <label>Year:</label>
                    <select name="year" required>
                        <option value="1">1</option>
                        <option value="2">2</option>
                        <option value="3">3</option>
                    </select>
                </div>

                <div class="form-group">
                    <label>Semester:</label>
                    <select name="semester" required>
                        <option value="1">1</option>
                        <option value="2">2</option>
                    </select>
                </div>

                <div class="form-group">
                    <label>Subject:</label>
                    <select name="subject" required>
                        <!-- BCA Year 1 Semester 1 Subjects -->
                        <option value="Programming in C">Programming in C</option>
                        <option value="Mathematics">Mathematics</option>
                        <option value="Soft Skill & Personality Development">Soft Skill & Personality Development</option>
                        <option value="Fundamental of Computer Application">Fundamental of Computer Application</option>
                        <option value="Basic of Information System">Basic of Information System</option>
                        <!-- BCA Year 1 Semester 2 Subjects -->
                        <option value="Operating System">Operating System</option>
                        <option value="Data Structure & Algorithm">Data Structure & Algorithm</option>
                        <option value="Discrete Mathematics">Discrete Mathematics</option>
                        <option value="Digital Electronics & Computer Organization">Digital Electronics & Computer Organization</option>
                        <option value="Database Management System">Database Management System</option>
                        <!-- BCA Year 2 Semester 1 Subjects -->
                        <option value="Object Oriented Programming Using Java">Object Oriented Programming Using Java</option>
                        <option value="Software Engineering">Software Engineering</option>
                        <option value="Computer Architecture">Computer Architecture</option>
                        <option value="Accounting & Financial Management">Accounting & Financial Management</option>
                        <!-- BCA Year 2 Semester 2 Subjects -->
                        <option value="Advanced Java Technology">Advanced Java Technology</option>
                        <option value="Design & Analysis of Algorithm">Design & Analysis of Algorithm</option>
                        <option value="Web Design Concept">Web Design Concept</option>
                        <option value="Computer Graphics">Computer Graphics</option>
                        <option value="Managerial Economics">Managerial Economics</option>
                    </select>
                </div>

                <div class="form-group">
                    <label>Unit:</label>
                    <select name="unit" required>
                        <option value="1">Unit 1</option>
                        <option value="2">Unit 2</option>
                        <option value="3">Unit 3</option>
                        <option value="4">Unit 4</option>
                        <option value="5">Unit 5</option>
                    </select>
                </div>

                <div class="form-group">
                    <label>PDF File:</label>
                    <input type="file" name="pdfFile" accept=".pdf" required>
                </div>

                <div class="form-group">
                    <label>Upload Action:</label>
                    <select name="uploadAction" required>
                        <option value="add">Add New File (if none exists)</option>
                        <option value="replace">Replace Existing File</option>
                    </select>
                    <small style="color: #666; display: block; margin-top: 5px;">
                        Choose "Add" to upload only if no file exists, or "Replace" to overwrite existing files
                    </small>
                </div>

                <button type="submit">Upload Notes</button>
            </form>
        </div>

        <div class="upload-section">
            <h2>🗑️ Delete Notes</h2>
            <div id="delete-message-area"></div>
            <form action="/admin/delete" method="POST">
                <div class="form-group">
                    <label>Course:</label>
                    <select name="course" required>
                        <option value="bca">BCA</option>
                        <option value="mca">MCA</option>
                        <option value="bba">BBA</option>
                        <option value="mba">MBA</option>
                    </select>
                </div>

                <div class="form-group">
                    <label>Subject:</label>
                    <select name="subject" required>
                        <!-- BCA Year 1 Semester 1 Subjects -->
                        <option value="Programming in C">Programming in C</option>
                        <option value="Mathematics">Mathematics</option>
                        <option value="Soft Skill & Personality Development">Soft Skill & Personality Development</option>
                        <option value="Fundamental of Computer Application">Fundamental of Computer Application</option>
                        <option value="Basic of Information System">Basic of Information System</option>
                        <!-- BCA Year 1 Semester 2 Subjects -->
                        <option value="Operating System">Operating System</option>
                        <option value="Data Structure & Algorithm">Data Structure & Algorithm</option>
                        <option value="Discrete Mathematics">Discrete Mathematics</option>
                        <option value="Digital Electronics & Computer Organization">Digital Electronics & Computer Organization</option>
                        <option value="Database Management System">Database Management System</option>
                        <!-- BCA Year 2 Semester 1 Subjects -->
                        <option value="Object Oriented Programming Using Java">Object Oriented Programming Using Java</option>
                        <option value="Software Engineering">Software Engineering</option>
                        <option value="Computer Architecture">Computer Architecture</option>
                        <option value="Accounting & Financial Management">Accounting & Financial Management</option>
                        <!-- BCA Year 2 Semester 2 Subjects -->
                        <option value="Advanced Java Technology">Advanced Java Technology</option>
                        <option value="Design & Analysis of Algorithm">Design & Analysis of Algorithm</option>
                        <option value="Web Design Concept">Web Design Concept</option>
                        <option value="Computer Graphics">Computer Graphics</option>
                        <option value="Managerial Economics">Managerial Economics</option>
                    </select>
                </div>

                <div class="form-group">
                    <label>Unit:</label>
                    <select name="unit" required>
                        <option value="1">Unit 1</option>
                        <option value="2">Unit 2</option>
                        <option value="3">Unit 3</option>
                        <option value="4">Unit 4</option>
                        <option value="5">Unit 5</option>
                    </select>
                </div>

                <button type="submit" style="background: #dc3545;" onclick="return confirm('Are you sure you want to delete this note?')">🗑️ Delete Notes</button>
            </form>
        </div>

        <div class="files-list">
            <h2>Uploaded Files</h2>
            <div id="filesList">Loading...</div>
        </div>
    </div>

    <script>
        // Load uploaded files
        fetch('/admin/files')
            .then(response => response.json())
            .then(files => {
                const filesList = document.getElementById('filesList');
                if (files.length === 0) {
                    filesList.innerHTML = '<p>No files uploaded yet.</p>';
                } else {
                    filesList.innerHTML = files.map(file =>
                        '<div class="file-item">' +
                        '<span>' + file.name + '</span>' +
                        '<span>' + file.size + '</span>' +
                        '</div>'
                    ).join('');
                }
            });

        // Show success/error messages based on URL parameters
        const urlParams = new URLSearchParams(window.location.search);
        const messageArea = document.getElementById('message-area');

        if (urlParams.has('success')) {
            const action = urlParams.get('success');
            let message = '';
            if (action === 'uploaded') {
                message = '✅ File uploaded successfully!';
            } else if (action === 'replaced') {
                message = '✅ File replaced successfully!';
            } else {
                message = '✅ Operation completed successfully!';
            }
            messageArea.innerHTML = '<div style="background: #d4edda; color: #155724; padding: 12px; border-radius: 8px; margin-bottom: 20px;">' + message + '</div>';
        }

        if (urlParams.has('error')) {
            const error = urlParams.get('error');
            let message = '';
            if (error === 'file_exists') {
                message = '❌ File already exists! Choose "Replace Existing File" if you want to overwrite it.';
            } else if (error === 'no_file') {
                message = '❌ No file selected for upload.';
            } else if (error === 'invalid_action') {
                message = '❌ Invalid upload action selected.';
            } else {
                message = '❌ Upload failed. Please try again.';
            }
            messageArea.innerHTML = '<div style="background: #f8d7da; color: #721c24; padding: 12px; border-radius: 8px; margin-bottom: 20px;">' + message + '</div>';
        }

        // Advanced drag & drop functionality
        function setupDragAndDrop() {
            const dropZone = document.getElementById('dropZone');

            dropZone.addEventListener('dragover', (e) => {
                e.preventDefault();
                dropZone.style.background = '#e6f3ff';
                dropZone.style.borderColor = '#357abd';
            });

            dropZone.addEventListener('dragleave', (e) => {
                e.preventDefault();
                dropZone.style.background = '#f8f9ff';
                dropZone.style.borderColor = '#4A90E2';
            });

            dropZone.addEventListener('drop', (e) => {
                e.preventDefault();
                dropZone.style.background = '#f8f9ff';
                dropZone.style.borderColor = '#4A90E2';

                const files = e.dataTransfer.files;
                for (let file of files) {
                    if (file.type.includes('pdf')) {
                        showUploadModal(file);
                    } else {
                        alert('❌ Please upload only PDF files');
                    }
                }
            });
        }

        function handleFileUpload(input) {
            const files = input.files;
            if (files.length > 0) {
                for (let file of files) {
                    if (file.type.includes('pdf')) {
                        showUploadModal(file);
                    } else {
                        alert('❌ Please upload only PDF files');
                    }
                }
            }
        }

        function showUploadModal(file) {
            const modal = document.createElement('div');
            modal.className = 'modal';
            modal.style.display = 'block';
            modal.innerHTML = '<div class="modal-content">' +
                '<span class="close-modal" onclick="document.body.removeChild(this.closest(\'.modal\'))">&times;</span>' +
                '<h3>📤 Upload File: ' + file.name + '</h3>' +
                '<form id="quickUploadForm" style="margin: 20px 0;">' +
                    '<div style="margin: 15px 0;">' +
                        '<label>Course:</label><br>' +
                        '<select id="uploadCourse" style="width: 100%; padding: 10px; margin: 5px 0; border-radius: 5px; border: 1px solid #ddd;">' +
                            '<option value="bca">BCA</option>' +
                            '<option value="mca">MCA</option>' +
                            '<option value="bba">BBA</option>' +
                            '<option value="mba">MBA</option>' +
                        '</select>' +
                    '</div>' +
                    '<div style="margin: 15px 0;">' +
                        '<label>Subject:</label><br>' +
                        '<select id="uploadSubject" style="width: 100%; padding: 10px; margin: 5px 0; border-radius: 5px; border: 1px solid #ddd;">' +
                            '<option value="Programming in C">Programming in C</option>' +
                            '<option value="Mathematics">Mathematics</option>' +
                            '<option value="Basic of Information System">Basic of Information System</option>' +
                            '<option value="Operating System">Operating System</option>' +
                        '</select>' +
                    '</div>' +
                    '<div style="margin: 15px 0;">' +
                        '<label>Unit:</label><br>' +
                        '<select id="uploadUnit" style="width: 100%; padding: 10px; margin: 5px 0; border-radius: 5px; border: 1px solid #ddd;">' +
                            '<option value="1">Unit 1</option>' +
                            '<option value="2">Unit 2</option>' +
                            '<option value="3">Unit 3</option>' +
                            '<option value="4">Unit 4</option>' +
                            '<option value="5">Unit 5</option>' +
                        '</select>' +
                    '</div>' +
                    '<div style="margin: 15px 0;">' +
                        '<label>Upload Action:</label><br>' +
                        '<select id="uploadAction" style="width: 100%; padding: 10px; margin: 5px 0; border-radius: 5px; border: 1px solid #ddd;">' +
                            '<option value="add">Add New File</option>' +
                            '<option value="replace">Replace Existing File</option>' +
                        '</select>' +
                    '</div>' +
                    '<div style="margin: 20px 0;">' +
                        '<button type="button" onclick="performQuickUpload(\'' + file.name + '\')" style="width: 100%; background: #4A90E2; color: white; border: none; padding: 15px; border-radius: 8px; cursor: pointer; font-size: 16px;">📤 Upload File</button>' +
                    '</div>' +
                '</form>' +
                '<div id="uploadProgress" style="display: none;">' +
                    '<div class="progress-bar">' +
                        '<div class="progress-fill" id="uploadProgressBar" style="width: 0%;"></div>' +
                    '</div>' +
                    '<div id="uploadStatus" style="margin-top: 10px; text-align: center;">Starting upload...</div>' +
                '</div>' +
            '</div>';
            document.body.appendChild(modal);

            // Store the file reference for later use
            window.currentUploadFile = file;
        }

        function performQuickUpload(filename) {
            const course = document.getElementById('uploadCourse').value;
            const subject = document.getElementById('uploadSubject').value;
            const unit = document.getElementById('uploadUnit').value;
            const action = document.getElementById('uploadAction').value;

            // Hide form and show progress
            document.getElementById('quickUploadForm').style.display = 'none';
            document.getElementById('uploadProgress').style.display = 'block';

            // Create FormData
            const formData = new FormData();
            formData.append('pdfFile', window.currentUploadFile);
            formData.append('course', course);
            formData.append('year', '1');
            formData.append('semester', '1');
            formData.append('subject', subject);
            formData.append('unit', unit);
            formData.append('uploadAction', action);

            // Simulate progress
            let progress = 0;
            const progressInterval = setInterval(() => {
                progress += 15;
                document.getElementById('uploadProgressBar').style.width = progress + '%';

                if (progress <= 30) {
                    document.getElementById('uploadStatus').textContent = 'Preparing upload...';
                } else if (progress <= 60) {
                    document.getElementById('uploadStatus').textContent = 'Uploading file...';
                } else if (progress <= 90) {
                    document.getElementById('uploadStatus').textContent = 'Processing...';
                } else if (progress < 100) {
                    document.getElementById('uploadStatus').textContent = 'Finalizing...';
                }

                if (progress >= 100) {
                    clearInterval(progressInterval);
                    document.getElementById('uploadStatus').textContent = 'Upload complete!';
                }
            }, 200);

            // Perform actual upload
            fetch('/admin/upload', {
                method: 'POST',
                body: formData
            })
            .then(response => response.text())
            .then(result => {
                clearInterval(progressInterval);
                document.getElementById('uploadProgressBar').style.width = '100%';

                setTimeout(() => {
                    document.body.removeChild(document.querySelector('.modal'));

                    if (result.includes('success') || result.includes('replaced')) {
                        alert('✅ File uploaded successfully!');
                        window.location.reload(); // Refresh to show updated files
                    } else if (result.includes('file_exists')) {
                        alert('❌ File already exists! Choose "Replace Existing File" to overwrite.');
                    } else {
                        alert('❌ Upload failed. Please try again.');
                    }

                    // Clean up
                    delete window.currentUploadFile;
                }, 1000);
            })
            .catch(error => {
                clearInterval(progressInterval);
                document.body.removeChild(document.querySelector('.modal'));
                alert('❌ Upload error: ' + error.message);
                delete window.currentUploadFile;
            });
        }

        // Analytics functions
        function refreshAnalytics() {
            fetch('/admin/analytics')
                .then(response => response.json())
                .then(data => {
                    document.getElementById('activeUsers').textContent = data.activeUsers;
                    document.getElementById('totalDownloads').textContent = data.totalDownloads;
                    document.getElementById('totalFiles').textContent = data.totalFiles;
                    document.getElementById('storageUsed').textContent = data.storageUsed;
                })
                .catch(error => {
                    console.error('Error fetching analytics:', error);
                });
        }

        // Initialize drag & drop on page load and load analytics
        document.addEventListener('DOMContentLoaded', function() {
            setupDragAndDrop();
            refreshAnalytics();

            // Auto-refresh analytics every 30 seconds
            setInterval(refreshAnalytics, 30000);
        });
    </script>
</body>
</html>`;

    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(adminHTML);
}

function handleFileUpload(req, res) {
    const cookies = req.headers.cookie;
    const sessionToken = cookies?.split('adminSession=')[1]?.split(';')[0];

    if (!sessionToken || !adminSessions.has(sessionToken)) {
        res.writeHead(302, { 'Location': '/admin' });
        res.end();
        return;
    }

    if (req.headers['content-type']?.includes('multipart/form-data')) {
        parseMultipartForm(req, (formData, files) => {
            if (files.pdfFile) {
                // Clean up form data by removing newlines and extra spaces
                const cleanCourse = formData.course.replace(/[\r\n\s]/g, '');
                const cleanSubject = formData.subject.replace(/[\r\n\s]/g, '');
                const cleanUnit = formData.unit.replace(/[\r\n\s]/g, '');
                const uploadAction = (formData.uploadAction || formData.action || 'add').replace(/[\r\n\s]/g, '');

                let filename;
                let filePath;

                if (uploadAction === 'add') {
                    // For "add", create unique filename with timestamp if file exists
                    const baseFilename = `${cleanCourse}_${cleanSubject}_Unit${cleanUnit}`;
                    const basePath = path.join(uploadsDir, `${baseFilename}.pdf`);

                    if (fs.existsSync(basePath)) {
                        // File exists, add timestamp to make it unique
                        const timestamp = Date.now();
                        filename = `${baseFilename}_${timestamp}.pdf`;
                    } else {
                        // First file, use base name
                        filename = `${baseFilename}.pdf`;
                    }
                    filePath = path.join(uploadsDir, filename);
                } else {
                    // For "replace", use base filename (will overwrite)
                    filename = `${cleanCourse}_${cleanSubject}_Unit${cleanUnit}.pdf`;
                    filePath = path.join(uploadsDir, filename);
                }

                const fileExists = fs.existsSync(filePath);

                console.log('DEBUG: Upload details:');
                console.log('- filename:', filename);
                console.log('- filePath:', filePath);
                console.log('- uploadAction:', uploadAction);
                console.log('- fileExists:', fileExists);

                // Proceed with upload to Cloudinary
                console.log('DEBUG: Uploading to Cloudinary');
                const buffer = Buffer.from(files.pdfFile.content, 'binary');

                // Upload to Cloudinary
                cloudinary.uploader.upload_stream(
                    {
                        resource_type: 'raw',
                        public_id: `edushare/pdfs/${filename.replace('.pdf', '')}`,
                        overwrite: (uploadAction === 'replace'),
                        format: 'pdf'
                    },
                    (error, result) => {
                        if (error) {
                            console.error('Cloudinary upload error:', error);
                            res.writeHead(302, { 'Location': '/admin.html?error=upload_failed' });
                            res.end();
                            return;
                        }

                        console.log('DEBUG: Cloudinary upload successful:', result.secure_url);

                        // Also save locally as backup (optional, for existing PDFs compatibility)
                        try {
                            fs.writeFileSync(filePath, buffer);
                        } catch (err) {
                            console.log('Local save skipped (not critical):', err.message);
                        }

                        const action = (uploadAction === 'replace' && fileExists) ? 'replaced' : 'uploaded';
                        console.log('DEBUG: Upload completed, action:', action);
                        res.writeHead(302, { 'Location': `/admin.html?success=${action}` });
                        res.end();
                    }
                ).end(buffer);
            } else {
                res.writeHead(302, { 'Location': '/admin.html?error=no_file' });
                res.end();
            }
        });
    }
}

function getUploadedFiles(res) {
    try {
        const files = fs.readdirSync(uploadsDir).map(filename => {
            const stats = fs.statSync(path.join(uploadsDir, filename));
            return {
                name: filename,
                size: stats.size,
                sizeFormatted: (stats.size / 1024).toFixed(1) + ' KB',
                modified: stats.mtime
            };
        });

        // Update total files count
        userStats.totalFiles = files.length;

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(files));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Failed to load files' }));
    }
}

function getSystemStats(res) {
    // Update stats with real data
    try {
        const files = fs.readdirSync(uploadsDir);
        userStats.totalFiles = files.length;
        userStats.systemHealth = Math.min(98 + Math.random() * 2, 100);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(userStats));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Failed to get stats' }));
    }
}

function getLiveStats(req, res) {
    const cookies = req.headers.cookie;
    const sessionToken = cookies?.split('adminSession=')[1]?.split(';')[0];

    if (!sessionToken || !adminSessions.has(sessionToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Unauthorized' }));
        return;
    }

    try {
        // Calculate real-time stats
        const now = Date.now();
        const twentyFourHoursAgo = now - (24 * 60 * 60 * 1000);
        const today = new Date().setHours(0, 0, 0, 0);

        // Clean up old data before calculating
        visitorData.visitors24h = visitorData.visitors24h.filter(timestamp => timestamp > twentyFourHoursAgo);
        visitorData.todayDownloads = visitorData.todayDownloads.filter(timestamp => timestamp >= today);

        const liveStats = {
            activeUsers: visitorData.activeUsers.size,
            todayDownloads: visitorData.todayDownloads.length,
            visitors24h: visitorData.visitors24h.length
        };

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(liveStats));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Failed to get live stats' }));
    }
}

function getAnalyticsData(req, res) {
    const cookies = req.headers.cookie;
    const sessionToken = cookies?.split('adminSession=')[1]?.split(';')[0];

    if (!sessionToken || !adminSessions.has(sessionToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Unauthorized' }));
        return;
    }

    try {
        // Calculate real-time data
        const files = fs.readdirSync(uploadsDir);
        let totalSize = 0;

        files.forEach(filename => {
            try {
                const stats = fs.statSync(path.join(uploadsDir, filename));
                totalSize += stats.size;
            } catch (e) {
                // Skip files that can't be read
            }
        });

        const analyticsData = {
            activeUsers: userStats.activeUsers,
            totalDownloads: userStats.totalDownloads,
            totalFiles: files.length,
            storageUsed: Math.round(totalSize / (1024 * 1024)) // Convert to MB
        };

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(analyticsData));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Failed to get analytics data' }));
    }
}

function handlePasswordChange(req, res) {
    const cookies = req.headers.cookie;
    const sessionToken = cookies?.split('adminSession=')[1]?.split(';')[0];

    if (!sessionToken || !adminSessions.has(sessionToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Unauthorized' }));
        return;
    }

    let body = '';
    req.on('data', chunk => {
        body += chunk.toString();
    });

    req.on('end', () => {
        try {
            const data = JSON.parse(body);
            const { currentPassword, newPassword } = data;

            if (currentPassword !== ADMIN_PASSWORD) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'Current password is incorrect' }));
                return;
            }

            if (!newPassword || newPassword.length < 6) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'New password must be at least 6 characters' }));
                return;
            }

            // In a real application, you would update the password in a secure way
            // For this demo, we'll just log it
            console.log('Password change requested. New password would be:', newPassword);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, message: 'Password updated successfully (demo mode)' }));
        } catch (error) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: 'Invalid request data' }));
        }
    });
}

function handleBackupCreate(req, res) {
    const cookies = req.headers.cookie;
    const sessionToken = cookies?.split('adminSession=')[1]?.split(';')[0];

    if (!sessionToken || !adminSessions.has(sessionToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Unauthorized' }));
        return;
    }

    try {
        // Create backup directory if it doesn't exist
        const backupDir = './backups';
        if (!fs.existsSync(backupDir)) {
            fs.mkdirSync(backupDir);
        }

        // For demo purposes, we'll just log the backup creation
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        console.log(`Backup created: backup_${timestamp}.zip (demo mode)`);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, message: 'Backup created successfully (demo mode)' }));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Failed to create backup' }));
    }
}

function handleFileDeleteAPI(pathname, req, res) {
    const cookies = req.headers.cookie;
    const sessionToken = cookies?.split('adminSession=')[1]?.split(';')[0];

    if (!sessionToken || !adminSessions.has(sessionToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Unauthorized' }));
        return;
    }

    const filename = decodeURIComponent(pathname.split('/admin/delete/')[1]);
    const filePath = path.join(uploadsDir, filename);

    try {
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            console.log('File deleted via API:', filename);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, message: 'File deleted successfully' }));
        } else {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: 'File not found' }));
        }
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Failed to delete file' }));
    }
}

function serveUploadedFile(pathname, res) {
    const filePath = '.' + pathname;
    const filename = path.basename(pathname);

    // Track download for analytics
    if (systemSettings.downloadTracking) {
        if (!downloadStats[filename]) {
            downloadStats[filename] = 0;
        }
        downloadStats[filename]++;
        userStats.totalDownloads++;

        // Track download for today's stats
        visitorData.todayDownloads.push(Date.now());

        // Log activity
        activityLog.unshift({
            time: new Date().toLocaleTimeString(),
            action: `File downloaded: ${filename}`,
            ip: 'User'
        });

        // Keep only last 50 log entries
        if (activityLog.length > 50) {
            activityLog = activityLog.slice(0, 50);
        }
    }

    fs.readFile(filePath, (error, content) => {
        if (error) {
            res.writeHead(404);
            res.end('File not found');
        } else {
            res.writeHead(200, {
                'Content-Type': 'application/pdf',
                'Content-Disposition': 'inline'
            });
            res.end(content);
        }
    });
}

function handleFileDelete(req, res) {
    const cookies = req.headers.cookie;
    const sessionToken = cookies?.split('adminSession=')[1]?.split(';')[0];

    if (!sessionToken || !adminSessions.has(sessionToken)) {
        res.writeHead(302, { 'Location': '/admin' });
        res.end();
        return;
    }

    let body = '';
    req.on('data', chunk => {
        body += chunk.toString();
    });

    req.on('end', () => {
        try {
            const params = new URLSearchParams(body);
            const course = params.get('course')?.replace(/[\r\n\s]/g, '');
            const subject = params.get('subject')?.replace(/[\r\n\s]/g, '');
            const unit = params.get('unit')?.replace(/[\r\n\s]/g, '');

            if (!course || !subject || !unit) {
                res.writeHead(400, { 'Content-Type': 'text/html' });
                res.end('<script>alert("Missing required fields!"); window.location.href="/admin";</script>');
                return;
            }

            const filename = `${course}_${subject}_Unit${unit}.pdf`;
            const filePath = path.join(uploadsDir, filename);

            console.log('DEBUG: Delete request for:', filename);

            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
                console.log('DEBUG: File deleted successfully:', filename);
                res.writeHead(200, { 'Content-Type': 'text/html' });
                res.end('<script>alert("Notes deleted successfully!"); window.location.href="/admin";</script>');
            } else {
                console.log('DEBUG: File not found for deletion:', filename);
                res.writeHead(200, { 'Content-Type': 'text/html' });
                res.end('<script>alert("Notes not found!"); window.location.href="/admin";</script>');
            }
        } catch (error) {
            console.error('Delete error:', error);
            res.writeHead(500, { 'Content-Type': 'text/html' });
            res.end('<script>alert("Error deleting notes!"); window.location.href="/admin";</script>');
        }
    });
}

// ===== CRUD API HANDLERS =====

// Helper function to read JSON file
function readJSONFile(filename) {
    try {
        const data = fs.readFileSync(`./data/${filename}`, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        return [];
    }
}

// Helper function to write JSON file
function writeJSONFile(filename, data) {
    fs.writeFileSync(`./data/${filename}`, JSON.stringify(data, null, 2));
}

// PROJECTS HANDLERS
function handleAddProject(req, res) {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
        try {
            const project = JSON.parse(body);
            project.id = Date.now().toString();
            project.createdAt = new Date().toISOString();

            const projects = readJSONFile('projects.json');
            projects.push(project);
            writeJSONFile('projects.json', projects);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, id: project.id }));
        } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });
}

function handleGetProjects(req, res) {
    try {
        const projects = readJSONFile('projects.json');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(projects));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
    }
}

function handleDeleteProject(req, res, pathname) {
    try {
        const id = pathname.split('/').pop();
        let projects = readJSONFile('projects.json');
        projects = projects.filter(p => p.id !== id);
        writeJSONFile('projects.json', projects);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
    }
}

// QUESTIONS HANDLERS
function handleAddQuestion(req, res) {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
        try {
            const question = JSON.parse(body);
            question.id = Date.now().toString();
            question.createdAt = new Date().toISOString();

            const questions = readJSONFile('questions.json');
            questions.push(question);
            writeJSONFile('questions.json', questions);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, id: question.id }));
        } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });
}

function handleGetQuestions(req, res) {
    try {
        const questions = readJSONFile('questions.json');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(questions));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
    }
}

function handleDeleteQuestion(req, res) {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
        try {
            const criteria = JSON.parse(body);
            let questions = readJSONFile('questions.json');

            // Filter based on provided criteria
            questions = questions.filter(q => {
                if (criteria.course && q.course !== criteria.course) return true;
                if (criteria.subject && q.subject !== criteria.subject) return true;
                if (criteria.unit && q.unit !== criteria.unit) return true;
                if (criteria.question && q.question !== criteria.question) return true;
                return false;
            });

            writeJSONFile('questions.json', questions);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));
        } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });
}

// EVENTS HANDLERS
function handleAddEvent(req, res) {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
        try {
            const event = JSON.parse(body);
            event.id = Date.now().toString();
            event.createdAt = new Date().toISOString();

            const events = readJSONFile('events.json');
            events.push(event);
            writeJSONFile('events.json', events);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, id: event.id }));
        } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });
}

function handleGetEvents(req, res) {
    try {
        const events = readJSONFile('events.json');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(events));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
    }
}

function handleDeleteEvent(req, res, pathname) {
    try {
        const id = pathname.split('/').pop();
        let events = readJSONFile('events.json');
        events = events.filter(e => e.id !== id);
        writeJSONFile('events.json', events);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
    }
}

// ASPIRE HANDLERS
function handleAddAspire(req, res) {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
        try {
            const roadmap = JSON.parse(body);
            roadmap.id = Date.now().toString();
            roadmap.createdAt = new Date().toISOString();

            const aspire = readJSONFile('aspire.json');
            aspire.push(roadmap);
            writeJSONFile('aspire.json', aspire);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, id: roadmap.id }));
        } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });
}

function handleGetAspire(req, res) {
    try {
        const aspire = readJSONFile('aspire.json');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(aspire));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
    }
}

function handleDeleteAspire(req, res, pathname) {
    try {
        const id = pathname.split('/').pop();
        let aspire = readJSONFile('aspire.json');
        aspire = aspire.filter(a => a.id !== id);
        writeJSONFile('aspire.json', aspire);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
    }
}

// UPDATE HANDLERS
function handleUpdateProject(req, res, pathname) {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
        try {
            const id = pathname.split('/').pop();
            const updatedData = JSON.parse(body);
            let projects = readJSONFile('projects.json');

            const index = projects.findIndex(p => p.id === id);
            if (index !== -1) {
                projects[index] = { ...projects[index], ...updatedData, id, updatedAt: new Date().toISOString() };
                writeJSONFile('projects.json', projects);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } else {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Project not found' }));
            }
        } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });
}

function handleUpdateQuestion(req, res, pathname) {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
        try {
            const id = pathname.split('/').pop();
            const updatedData = JSON.parse(body);
            let questions = readJSONFile('questions.json');

            const index = questions.findIndex(q => q.id === id);
            if (index !== -1) {
                questions[index] = { ...questions[index], ...updatedData, id, updatedAt: new Date().toISOString() };
                writeJSONFile('questions.json', questions);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } else {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Question not found' }));
            }
        } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });
}

function handleUpdateEvent(req, res, pathname) {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
        try {
            const id = pathname.split('/').pop();
            const updatedData = JSON.parse(body);
            let events = readJSONFile('events.json');

            const index = events.findIndex(e => e.id === id);
            if (index !== -1) {
                events[index] = { ...events[index], ...updatedData, id, updatedAt: new Date().toISOString() };
                writeJSONFile('events.json', events);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } else {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Event not found' }));
            }
        } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });
}

function handleUpdateAspire(req, res, pathname) {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
        try {
            const id = pathname.split('/').pop();
            const updatedData = JSON.parse(body);
            let aspire = readJSONFile('aspire.json');

            const index = aspire.findIndex(a => a.id === id);
            if (index !== -1) {
                aspire[index] = { ...aspire[index], ...updatedData, id, updatedAt: new Date().toISOString() };
                writeJSONFile('aspire.json', aspire);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } else {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Roadmap not found' }));
            }
        } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });
}

// Only start server if not in Vercel environment
if (process.env.VERCEL !== '1') {
    server.listen(port, '0.0.0.0', () => {
        console.log(`🚀 EduHub Student Portal server running at:`);
        console.log(`📱 Local: http://localhost:${port}`);
        console.log(`🌐 Network: http://YOUR_LOCAL_IP:${port}`);
        console.log(`\n📋 To access on your phone:`);
        console.log(`1. Make sure your phone and computer are on the same WiFi network`);
        console.log(`2. Find your computer's IP address and replace YOUR_LOCAL_IP above`);
        console.log(`3. Open the network URL on your phone's browser`);
    });
}

// Export for Vercel
module.exports = server;// AI Chatbot handler - manages app operations via natural language requests
function handleChat(req, res) {
    let body = '';
    req.on('data', chunk => {
        body += chunk.toString();
    });

    req.on('end', () => {
        let message = '';
        try {
            const data = JSON.parse(body);
            message = data.message || '';
        } catch (e) {
            const formData = querystring.parse(body);
            message = formData.message || '';
        }

        const lowerMsg = message.toLowerCase();
        let reply = '';

        // Get system stats
        if (lowerMsg.includes('stats') || lowerMsg.includes('statistics')) {
            const files = fs.readdirSync(uploadsDir);
            reply = JSON.stringify({
                type: 'stats',
                activeUsers: userStats.activeUsers,
                totalDownloads: userStats.totalDownloads,
                totalFiles: files.length,
                systemHealth: userStats.systemHealth
            });
        }
        // List files
        else if (lowerMsg.includes('list files') || lowerMsg.includes('show files')) {
            const files = fs.readdirSync(uploadsDir).map(f => f);
            reply = JSON.stringify({
                type: 'files',
                files: files
            });
        }
        // Get app info
        else if (lowerMsg.includes('help') || lowerMsg.includes('info') || lowerMsg.includes('what can you do')) {
            reply = JSON.stringify({
                type: 'info',
                message: 'I am EduShare AI Assistant. I can help you with: 1) View system stats (say "stats"), 2) List uploaded files (say "list files"), 3) Get app info (say "help"), 4) Navigate to admin panel, 5) Answer questions about courses and subjects.'
            });
        }
        // Navigation help
        else if (lowerMsg.includes('admin') || lowerMsg.includes('dashboard')) {
            reply = JSON.stringify({
                type: 'navigate',
                url: '/admin.html',
                message: 'You can access the admin panel at /admin.html'
            });
        }
        // Default response
        else {
            reply = JSON.stringify({
                type: 'default',
                message: 'I understand you said: "' + message + '". I can help with stats, files, and app info. Try "stats", "list files", or "help".'
            });
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ reply: JSON.parse(reply) }));
    });
}