# 🎓 EducationHub - Complete Admin Guide

## 🚀 Getting Started

### 1. Starting the Portal
```bash
cd college-portal-main
node server.js
```
The server will start on: **http://localhost:3005**

### 2. Admin Access
- **Advanced Dashboard**: `http://localhost:3005/admin.html`
- **Basic Admin Panel**: `http://localhost:3005/admin`
- **Password**: Set via `ADMIN_PASSWORD` environment variable (see README)

---

## 🎛️ Advanced Admin Dashboard Features

### 📊 **Real-Time Statistics**
- **Total Files**: Live count of uploaded PDFs
- **Active Users**: Current user engagement metrics
- **Downloads Today**: Real-time download tracking
- **System Health**: Server performance monitoring

### 📁 **File Management**
- **📤 Upload Files**: Drag & drop or click to upload
- **🗂️ File Manager**: View, download, delete files
- **📦 Bulk Upload**: Multiple file operations
- **🧹 Cleanup Tools**: Remove outdated content

### 👥 **User Management**
- **👁️ View Users**: Monitor active users
- **📊 User Analytics**: Engagement statistics
- **💾 Export Data**: Download user reports
- **🚫 Block Users**: Security controls

### ⚙️ **System Configuration**
- **🔐 Change Password**: Update admin credentials via environment variable
- **🔧 Maintenance Mode**: System management
- **📧 Email Settings**: Notification controls
- **📋 Download Tracking**: Analytics toggle

### 📈 **Analytics & Reports**
- **📋 Generate Reports**: Comprehensive data analysis
- **🚦 Traffic Analysis**: Usage patterns
- **⭐ Popular Content**: Most accessed files
- **📊 Export Analytics**: Data visualization

### 🛡️ **Backup & Security**
- **💾 Create Backup**: Full system backup
- **⏰ Schedule Backup**: Automated backups
- **🔄 Restore System**: Recovery options
- **🔍 Security Scan**: Vulnerability checks

### 📊 **System Monitor**
- **CPU Usage**: Real-time processor monitoring
- **Memory Usage**: RAM utilization tracking
- **Storage Usage**: Disk space management
- **⚡ System Optimization**: Performance tuning

---

## 🔧 Admin Controls You Have

### **Essential Controls**
✅ **File Upload/Delete** - Complete content management
✅ **Password Management** - Security updates via environment variable
✅ **User Activity Tracking** - Real-time monitoring
✅ **System Statistics** - Performance metrics
✅ **Backup Creation** - Data protection
✅ **Download Analytics** - Usage insights

### **Advanced Features**
✅ **Real-time Dashboard** - Live system monitoring
✅ **API-based Operations** - Modern admin interface
✅ **Secure Authentication** - Session-based access with env-managed password
✅ **File Manager** - Professional file operations
✅ **System Health Monitoring** - Performance tracking
✅ **Activity Logging** - Complete audit trail

### **Security Features**
✅ **Session Management** - Secure admin access via environment-managed password
✅ **Password Protection** - Credentials from environment variables only (never hardcoded)
✅ **File Validation** - Upload security checks
✅ **Access Control** - User permission management

### **Environment Variables**
- **ADMIN_PASSWORD**: Admin password (set in .env file; read from environment at runtime)
- **CLOUDINARY_CLOUD_NAME**: Cloudinary cloud name
- **CLOUDINARY_API_KEY**: Cloudinary API key
- **CLOUDINARY_API_SECRET**: Cloudinary API secret

---

## 📱 Access Methods

### **For Admin (You)**
1. **Advanced Dashboard**:
   - URL: `http://localhost:3005/admin.html`
   - Features: Complete control center with all tools

2. **Basic Admin Panel**:
   - URL: `http://localhost:3005/admin`
   - Features: Simple file upload/delete interface

### **For Students**
1. **Main Portal**:
   - URL: `http://localhost:3005`
   - Features: Browse and download study materials

---

## 🎯 What Makes This Admin System Professional

### **Modern Interface**
- **Responsive Design** - Works on all devices
- **Real-time Updates** - Live data without refresh
- **Professional UI** - Clean, intuitive interface
- **Modal Windows** - Smooth user experience

### **Complete Functionality**
- **File Management** - Upload, delete, organize
- **User Analytics** - Track engagement and usage
- **System Monitoring** - CPU, memory, storage
- **Security Controls** - Environment-managed passwords

### **Enterprise Features**
- **API-based Backend** - Modern REST endpoints
- **Session Management** - Secure authentication via environment variables
- **Activity Logging** - Complete audit trail
- **Backup System** - Data protection
- **Real-time Statistics** - Live performance metrics

---

## 🚀 Quick Start Commands

### **Start Server**
```bash
cd college-portal-main
node server.js
```

### **Set Up Environment Variables**
1. Copy `.env.example` to `.env`
2. Add your Cloudinary credentials and admin password to `.env`
3. Start server: `node server.js`

### **Access Admin Dashboard**
1. Open browser: `http://localhost:3005/admin.html`
2. Enter your admin password
3. Full admin control at your fingertips!

### **Student Access**
- Students visit: `http://localhost:3005`
- No password needed for viewing materials

---

## 📋 File Management

### **Upload Process**
1. Select course, subject, unit
2. Choose PDF file
3. Upload automatically organizes files

### **File Naming Convention**
`{course}_{subject}_Unit{number}.pdf`
- Example: `bca_ProgramminginC_Unit1.pdf`

### **Supported Operations**
- ✅ Upload new files
- ✅ Replace existing files
- ✅ Delete files
- ✅ View file details
- ✅ Download files
- ✅ Bulk operations

---

## 🔐 Security Features

### **Admin Authentication**
- Password from environment variable `ADMIN_PASSWORD`
- Session-based security
- Automatic logout on inactivity

### **File Security**
- PDF validation on upload
- Secure file storage
- Access logging

### **System Security**
- No hardcoded secrets - all credentials from environment variables
- Session management
- Input validation
- Error handling

### **Why Environment Variables Matter**
- Keeps credentials out of git history
- Safe for public repository sharing
- Easy to rotate passwords without code changes
- Follows security best practices for Node.js apps

Your EducationHub portal now has **professional-grade admin controls** with complete file management, user analytics, system monitoring, and security features!