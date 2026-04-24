const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const bodyParser = require('body-parser');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 5003;

// --- Security Middlewares ---

// Global Rate Limiter to prevent DDoS and scraping
const apiRateLimit = new Map();
const globalRateLimiter = (req, res, next) => {
    const ip = req.ip;
    const now = Date.now();
    const limit = 100; // 100 requests
    const windowMs = 1 * 60 * 1000; // 1 minute

    if (!apiRateLimit.has(ip)) {
        apiRateLimit.set(ip, { count: 1, firstRequest: now });
        return next();
    }

    const data = apiRateLimit.get(ip);
    if (now - data.firstRequest > windowMs) {
        apiRateLimit.set(ip, { count: 1, firstRequest: now });
        return next();
    }

    data.count++;
    if (data.count > limit) {
        console.warn(`[SECURITY] Global Rate limit exceeded for IP: ${ip}`);
        return res.status(429).json({ error: 'Too many requests. Please slow down.' });
    }

    next();
};

app.use('/api/', globalRateLimiter);

// Prevent Parameter Pollution
app.use((req, res, next) => {
    if (req.query) {
        for (let key in req.query) {
            if (Array.isArray(req.query[key])) {
                req.query[key] = req.query[key][req.query[key].length - 1];
            }
        }
    }
    next();
});

// Security Middleware (Relaxed for Development/Local Testing)
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            ...helmet.contentSecurityPolicy.getDefaultDirectives(),
            "script-src": ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net", "https://www.googletagmanager.com"],
            "img-src": ["'self'", "data:", "https:*", "blob:"],
            "font-src": ["'self'", "https:", "data:"],
            "connect-src": ["'self'", "*", "http://localhost:*", "http://127.0.0.1:*"],
            "frame-src": ["'self'", "https://www.youtube.com"],
        },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Additional Security Headers
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN'); // Allow same origin framing
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
});

// Middleware
app.use(cors({
    origin: '*', // For development, should be restricted in production
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true }));

// --- Serve Static Files (Frontend) ---
app.use(express.static(__dirname));

// --- Input Sanitization Middleware ---
const sanitizeInput = (req, res, next) => {
    if (req.body) {
        for (let key in req.body) {
            if (typeof req.body[key] === 'string') {
                req.body[key] = req.body[key].replace(/[&<>"']/g, (m) => ({
                    '&': '&amp;',
                    '<': '&lt;',
                    '>': '&gt;',
                    '"': '&quot;',
                    "'": '&#39;'
                })[m]);
            }
        }
    }
    next();
};

app.use(sanitizeInput);

// Request Logging Middleware
app.use((req, res, next) => {
    console.log(`[DEBUG] ${new Date().toISOString()} - ${req.method} ${req.originalUrl || req.url}`);
    next();
});

// --- MySQL Connection Configuration ---
const dbConfig = {
    host: process.env.DB_HOST || '127.0.0.1',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '123456789'
};

const dbName = process.env.DB_NAME || 'autoparts_final_db';
const db = mysql.createPool({
    ...dbConfig,
    database: dbName,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    ssl: {
        rejectUnauthorized: false // Required for some free DB hostings
    },
    multipleStatements: true // Enable for migrations/setup if needed
});

// Initialize Database Tables and Indexes
const initializeDB = async () => {
    let connection;
    try {
        // First, connect without a database to create it if it doesn't exist
        const tempConn = await mysql.createConnection(dbConfig).promise();
        await tempConn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
        await tempConn.end();

        connection = await db.promise().getConnection();
        console.log(`Connected to MySQL Database: ${dbName}`);

        // Create Users Table
        await connection.query(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                full_name VARCHAR(255) NOT NULL,
                email VARCHAR(255) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                profile_image LONGTEXT,
                bio TEXT,
                phone VARCHAR(50),
                address VARCHAR(255),
                upload_count_today INT DEFAULT 0,
                total_sold INT DEFAULT 0,
                last_upload_date DATE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_email (email),
                INDEX idx_phone (phone)
            )
        `);

        // Create Ratings Table
        await connection.query(`
            CREATE TABLE IF NOT EXISTS ratings (
                id INT AUTO_INCREMENT PRIMARY KEY,
                seller_id INT NOT NULL,
                buyer_id INT NOT NULL,
                rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
                comment TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE CASCADE,
                UNIQUE KEY unique_rating (seller_id, buyer_id)
            )
        `);

        // Create Products Table
        await connection.query(`
            CREATE TABLE IF NOT EXISTS products (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT,
                name_en VARCHAR(255) NOT NULL,
                name_ar VARCHAR(255) NOT NULL,
                price DECIMAL(10, 2) NOT NULL,
                contact VARCHAR(50) NOT NULL,
                category VARCHAR(50) DEFAULT 'all',
                \`condition\` VARCHAR(50) DEFAULT 'New',
                location VARCHAR(255) DEFAULT NULL,
                seller_name VARCHAR(255) DEFAULT 'Guest',
                date DATE NOT NULL,
                image LONGTEXT NOT NULL,
                isNew BOOLEAN DEFAULT 0,
                status VARCHAR(20) DEFAULT 'available',
                sold_at DATETIME DEFAULT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                INDEX idx_status_date (status, date),
                INDEX idx_user_id (user_id),
                INDEX idx_category (category)
            )
        `);

        // Create Sold History Table (Archive)
        await connection.query(`
            CREATE TABLE IF NOT EXISTS sold_history (
                id INT PRIMARY KEY,
                user_id INT,
                name_en VARCHAR(255) NOT NULL,
                name_ar VARCHAR(255) NOT NULL,
                price DECIMAL(10, 2) NOT NULL,
                contact VARCHAR(50) NOT NULL,
                category VARCHAR(50) DEFAULT 'all',
                \`condition\` VARCHAR(50) DEFAULT 'New',
                location VARCHAR(255) DEFAULT NULL,
                seller_name VARCHAR(255) DEFAULT 'Guest',
                date DATE NOT NULL,
                image LONGTEXT NOT NULL,
                isNew BOOLEAN DEFAULT 0,
                status VARCHAR(20) DEFAULT 'sold',
                sold_at DATETIME DEFAULT NULL,
                archived_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_user_id (user_id)
            )
        `);

        // Create Favorites Table
        await connection.query(`
            CREATE TABLE IF NOT EXISTS favorites (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                product_id INT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
                UNIQUE KEY unique_fav (user_id, product_id)
            )
        `);

        // Create Requests Table
        await connection.query(`
            CREATE TABLE IF NOT EXISTS requests (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT,
                part_name VARCHAR(255) NOT NULL,
                category VARCHAR(50) DEFAULT 'other',
                location VARCHAR(100),
                details TEXT,
                phone VARCHAR(50),
                image LONGTEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        `);

        // --- Database Schema Initialized ---
        console.log('Database Schema Re-initialized Successfully.');
    } catch (err) {
        console.error('Database Initialization Error:', err);
    } finally {
        if (connection) connection.release();
    }
};

initializeDB();

// --- Background Task: Archive Sold Products ---
// This task runs every hour and moves sold products older than 47 hours to sold_history table
const archiveOldSoldProducts = async () => {
    console.log('[Background Task] Checking for old sold products to archive...');
    let connection;
    try {
        connection = await db.promise().getConnection();
        await connection.beginTransaction(); // Use Transaction for safety

        // 1. Get products to archive
        const [toArchive] = await connection.query(`
            SELECT * FROM products 
            WHERE status = 'sold' 
            AND sold_at < DATE_SUB(NOW(), INTERVAL 47 HOUR)
        `);

        if (toArchive.length > 0) {
            console.log(`[Background Task] Archiving ${toArchive.length} products...`);
            
            for (const p of toArchive) {
                // 2. Insert into sold_history
                await connection.query(`
                    INSERT IGNORE INTO sold_history 
                    (id, user_id, name_en, name_ar, price, contact, category, \`condition\`, location, seller_name, date, image, isNew, status, sold_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [p.id, p.user_id, p.name_en, p.name_ar, p.price, p.contact, p.category, p.condition, p.location, p.seller_name, p.date, p.image, p.isNew, p.status, p.sold_at]);

                // 3. Delete from products
                await connection.query('DELETE FROM products WHERE id = ?', [p.id]);
            }
            await connection.commit();
            console.log(`[Background Task] Successfully archived ${toArchive.length} products.`);
        } else {
            await connection.rollback();
            console.log('[Background Task] No products to archive.');
        }
    } catch (err) {
        if (connection) await connection.rollback();
        console.error('[Background Task Error]:', err);
    } finally {
        if (connection) connection.release();
    }
};

// Run archiving task immediately on start and then every hour
archiveOldSoldProducts();
setInterval(archiveOldSoldProducts, 60 * 60 * 1000); // 1 hour interval

// Simple Rate Limiter for Auth Routes
const loginAttempts = new Map();
const authRateLimiter = (req, res, next) => {
    const ip = req.ip;
    const now = Date.now();
    const limit = 5; // 5 attempts
    const windowMs = 15 * 60 * 1000; // 15 minutes

    if (!loginAttempts.has(ip)) {
        loginAttempts.set(ip, { count: 1, firstAttempt: now });
        return next();
    }

    const attempts = loginAttempts.get(ip);
    if (now - attempts.firstAttempt > windowMs) {
        loginAttempts.set(ip, { count: 1, firstAttempt: now });
        return next();
    }

    attempts.count++;
    if (attempts.count > limit) {
        return res.status(429).json({ error: 'Too many attempts. Please try again in 15 minutes.' });
    }

    next();
};

// --- Auth Endpoints ---

app.get('/api/users/me/:id', async (req, res) => {
    const userId = req.params.id;
    // Get local date in YYYY-MM-DD format (timezone-agnostic for the server)
    const today = new Date().toLocaleDateString('en-CA'); 
    
    try {
        const [rows] = await db.promise().query(
            'SELECT id, full_name, email, profile_image, bio, phone, total_sold, upload_count_today, last_upload_date FROM users WHERE id = ?',
            [userId]
        );
        
        if (rows.length === 0) return res.status(404).json({ error: 'User not found' });
        
        let user = rows[0];
        // Format last_upload_date to YYYY-MM-DD string without timezone conversion
        let lastDateStr = '';
        if (user.last_upload_date) {
            const d = new Date(user.last_upload_date);
            lastDateStr = d.toLocaleDateString('en-CA');
        }
        
        console.log(`[Limit Sync Check] User: ${userId}, Server Today: ${today}, Last Upload: ${lastDateStr}, DB Count: ${user.upload_count_today}`);

        if (lastDateStr !== today) {
            console.log(`[Limit Sync Check] Resetting count for user ${userId} (New Day).`);
            user.upload_count_today = 0;
            user.last_upload_date = today;
            await db.promise().query('UPDATE users SET upload_count_today = 0, last_upload_date = ? WHERE id = ?', [today, userId]);
        }
        
        res.json(user);
    } catch (err) {
        console.error('[Limit Sync Error]:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/register', authRateLimiter, async (req, res) => {
    try {
        const { full_name, email, password, phone } = req.body;
        
        console.log(`[REGISTER] Request body:`, { full_name, email, phone });

        if (!full_name || !email || !password || !phone) {
            console.log('[REGISTER] Missing fields');
            return res.status(400).json({ error: 'Missing required fields' });
        }

        // 1. Check if email exists
        const [emailRows] = await db.promise().query('SELECT id FROM users WHERE email = ?', [email.trim()]);
        if (emailRows.length > 0) {
            console.log(`[REGISTER] Email already exists: ${email}`);
            return res.status(400).json({ 
                error: 'Email already exists',
                message_ar: 'هذا البريد الإلكتروني مسجل بالفعل! جرب تسجيل الدخول.',
                message_en: 'This email is already registered! Try logging in.'
            });
        }

        // 2. Check phone limit
        const [phoneRows] = await db.promise().query('SELECT id FROM users WHERE phone = ?', [phone]);
        if (phoneRows.length >= 2) {
            console.log(`[REGISTER] Phone limit reached for: ${phone}`);
            return res.status(400).json({ 
                error: 'Phone limit reached', 
                message_ar: 'عذراً، هذا الرقم مسجل به حسابين بالفعل. لا يمكن إنشاء أكثر من حسابين بنفس الرقم.',
                message_en: 'Sorry, this phone number is already linked to 2 accounts. Max 2 accounts per phone allowed.'
            });
        }

        console.log('[REGISTER] Hashing password...');
        const hashedPassword = await bcrypt.hash(password, 10);
        
        console.log('[REGISTER] Inserting user into DB...');
        const query = 'INSERT INTO users (full_name, email, password, phone) VALUES (?, ?, ?, ?)';
        const [result] = await db.promise().query(query, [full_name, email, hashedPassword, phone]);
        
        console.log(`[REGISTER SUCCESS] User ID: ${result.insertId}`);
        res.status(201).json({ message: 'User registered successfully', userId: result.insertId });
    } catch (err) {
        console.error(`[REGISTER ERROR]:`, err);
        res.status(500).json({ 
            error: 'Internal Server Error',
            message: err.message 
        });
    }
});

app.post('/api/login', authRateLimiter, (req, res) => {
    const { email, password } = req.body;
    console.log(`[LOGIN ATTEMPT] Email: ${email}`);
    
    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }

    const query = 'SELECT * FROM users WHERE email = ?';
    db.query(query, [email], async (err, results) => {
        if (err) {
            console.error(`[LOGIN DB ERROR] for ${email}:`, err.message);
            return res.status(500).json({ error: 'Database error occurred' });
        }
        
        if (results.length === 0) {
            console.log(`[LOGIN FAILED] User not found: ${email}`);
            return res.status(401).json({ error: 'Invalid email or password' });
        }
        
        const user = results[0];
        try {
            console.log(`[LOGIN] User found in DB. Comparing passwords...`);
            // Add trimming for comparison just in case, but bcrypt handles the raw string
            const isMatch = await bcrypt.compare(password, user.password);
            
            if (!isMatch) {
                console.log(`[LOGIN FAILED] Password mismatch for: ${email}`);
                // Debug (REMOVE IN PRODUCTION): console.log(`Input: "${password}", Stored Hash: "${user.password}"`);
                return res.status(401).json({ error: 'Invalid email or password' });
            }
            
            console.log(`[LOGIN SUCCESS] User: ${email}, ID: ${user.id}`);
            res.json({ 
                message: 'Login successful', 
                user: { 
                    id: user.id,
                    full_name: user.full_name,
                    email: user.email,
                    phone: user.phone,
                    address: user.address,
                    total_sold: user.total_sold,
                    profile_image: user.profile_image,
                    bio: user.bio,
                    upload_count_today: user.upload_count_today,
                    last_upload_date: user.last_upload_date
                } 
            });
        } catch (bcryptErr) {
            console.error(`[LOGIN BCRYPT ERROR] for ${email}:`, bcryptErr.message);
            res.status(500).json({ error: 'Error validating password' });
        }
    });
});

app.put('/api/users/:id', (req, res) => {
    const userId = req.params.id;
    const { full_name, bio, phone, profile_image, userId: requesterId } = req.body;

    console.log(`[Profile Update] Request received for UserID: ${userId}`);

    if (parseInt(userId) !== parseInt(requesterId)) {
        console.warn(`[Profile Update] Unauthorized attempt: ${requesterId} tried to update ${userId}`);
        return res.status(403).json({ error: 'Unauthorized profile update' });
    }

    // 1. Get current data from DB to check locking
    db.query('SELECT phone FROM users WHERE id = ?', [userId], (err, results) => {
        if (err) {
            console.error(`[Profile Update] DB Select Error:`, err);
            return res.status(500).json({ error: err.message });
        }
        if (results.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const dbUser = results[0];
        
        // Lock phone if set (not null, not empty, not "null")
        const isDbPhoneSet = dbUser.phone && String(dbUser.phone).trim() !== "" && String(dbUser.phone).toLowerCase() !== "null";
        
        const proceedWithUpdate = async (finalPhone) => {
            const updateQuery = 'UPDATE users SET full_name = ?, bio = ?, phone = ?, profile_image = ? WHERE id = ?';
            db.query(updateQuery, [full_name, bio, finalPhone, profile_image, userId], (err, updateResult) => {
                if (err) {
                    console.error(`[Profile Update] DB Update Error:`, err);
                    return res.status(500).json({ error: err.message });
                }
                
                // Return fresh data
                db.query('SELECT id, full_name, email, profile_image, bio, phone, total_sold, upload_count_today, last_upload_date FROM users WHERE id = ?', [userId], (err, userRows) => {
                    if (err) return res.status(500).json({ error: err.message });
                    res.json({ message: 'Profile updated successfully', user: userRows[0] });
                });
            });
        };

        if (isDbPhoneSet) {
            proceedWithUpdate(dbUser.phone);
        } else if (phone) {
            // Check if this new phone already has 2 accounts
            db.query('SELECT id FROM users WHERE phone = ?', [phone], (err, phoneRows) => {
                if (err) return res.status(500).json({ error: err.message });
                if (phoneRows.length >= 2) {
                    return res.status(400).json({ 
                        error: 'Phone limit reached',
                        message_ar: 'هذا الرقم مسجل به حسابين بالفعل.',
                        message_en: 'This phone number is already linked to 2 accounts.'
                    });
                }
                proceedWithUpdate(phone);
            });
        } else {
            proceedWithUpdate(null);
        }
    });
});

// --- API Endpoints ---

app.get('/api/products', (req, res) => {
    // Return all available products + sold products that were sold less than 47 hours ago
    const query = `
        SELECT * FROM products 
        WHERE status = 'available' 
        OR (status = 'sold' AND sold_at > DATE_SUB(NOW(), INTERVAL 47 HOUR))
        ORDER BY date DESC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

app.post('/api/products', async (req, res) => {
    const p = req.body;
    const userId = p.user_id;
    const today = new Date().toLocaleDateString('en-CA');

    // Basic Input Validation
    if (!p.name_en || !p.price || !p.image) {
        return res.status(400).json({ error: 'Missing required product fields' });
    }

    if (p.name_en.length > 100 || (p.name_ar && p.name_ar.length > 100)) {
        return res.status(400).json({ error: 'Product name too long (max 100 chars)' });
    }

    if (isNaN(p.price) || p.price < 0 || p.price > 1000000) {
        return res.status(400).json({ error: 'Invalid price range' });
    }

    try {
        // 1. Fetch User Data (The Source of Truth for contact/location)
        const [userRows] = await db.promise().query(
            'SELECT full_name, phone, upload_count_today, last_upload_date FROM users WHERE id = ?', 
            [userId]
        );

        if (userRows.length === 0) return res.status(404).json({ error: 'User not found' });

        const userData = userRows[0];
        let { upload_count_today, last_upload_date } = userData;
        
        // Check Daily Limit
        let lastDateStr = '';
        if (last_upload_date) {
            const d = new Date(last_upload_date);
            lastDateStr = d.toLocaleDateString('en-CA');
        }

        if (lastDateStr !== today) {
            upload_count_today = 0;
        }

        if (upload_count_today >= 2) {
            return res.status(403).json({ 
                error: 'Daily limit reached', 
                message_ar: 'لقد وصلت للحد الأقصى من المنتجات اليوم (2 منتجات).',
                message_en: 'You have reached the daily limit for products (2 products).' 
            });
        }
        
        // 2. Insert Product using user's REGISTERED data
        const query = 'INSERT INTO products (user_id, name_en, name_ar, price, contact, category, \`condition\`, location, seller_name, date, image, isNew, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
        const values = [
            userId, 
            p.name_en, 
            p.name_ar || p.name_en, 
            p.price, 
            userData.phone, // ALWAYS use registered phone
            p.category || 'all', 
            p.condition || 'New', 
            null, // No address/location
            userData.full_name, // ALWAYS use registered name
            p.date, 
            p.image, 
            p.isNew ? 1 : 0, 
            'available'
        ];
        
        const [result] = await db.promise().query(query, values);

        // 3. Update User Upload Count
        const newCount = upload_count_today + 1;
        await db.promise().query(
            'UPDATE users SET upload_count_today = ?, last_upload_date = ? WHERE id = ?',
            [newCount, today, userId]
        );

        console.log(`✅ Product added successfully with user's registered info.`);
        res.status(201).json({ 
            message: 'Product added successfully', 
            id: result.insertId,
            remaining_uploads: 5 - newCount
        });
    } catch (err) {
        console.error('❌ MySQL Product Upload Error:', err);
        res.status(500).json({ error: `Database error: ${err.message}` });
    }
});

// Get My Listings
app.get('/api/products/user/:userId', (req, res) => {
    const { userId } = req.params;
    // Unified query to get active/recent-sold products AND archived sold products
    const query = `
        SELECT id, user_id, name_en, name_ar, price, contact, category, \`condition\`, location, seller_name, date, image, isNew, status, sold_at 
        FROM products 
        WHERE user_id = ?
        UNION ALL
        SELECT id, user_id, name_en, name_ar, price, contact, category, \`condition\`, location, seller_name, date, image, isNew, status, sold_at 
        FROM sold_history 
        WHERE user_id = ?
        ORDER BY date DESC
    `;
    db.query(query, [userId, userId], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

app.get('/api/sales/total', (req, res) => {
    // Count all products with status 'sold' from both tables
    const query = `
        SELECT (
            (SELECT COUNT(*) FROM products WHERE status = 'sold') + 
            (SELECT COUNT(*) FROM sold_history)
        ) as total
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ total: results[0].total });
    });
});

app.delete('/api/products/:id', (req, res) => {
    const { userId } = req.body;
    const productId = req.params.id;

    // Check products table first
    const verifyQuery = 'SELECT user_id FROM products WHERE id = ?';
    db.query(verifyQuery, [productId], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        
        if (results.length > 0) {
            if (results[0].user_id != userId) return res.status(403).json({ error: 'Forbidden' });
            
            db.query('DELETE FROM products WHERE id = ?', [productId], (err) => {
                if (err) return res.status(500).json({ error: err.message });
                return res.json({ message: 'Product deleted successfully' });
            });
        } else {
            // Check sold_history table
            const verifyHistoryQuery = 'SELECT user_id FROM sold_history WHERE id = ?';
            db.query(verifyHistoryQuery, [productId], (err, historyResults) => {
                if (err) return res.status(500).json({ error: err.message });
                if (historyResults.length === 0) return res.status(404).json({ error: 'Product not found' });
                if (historyResults[0].user_id != userId) return res.status(403).json({ error: 'Forbidden' });

                db.query('DELETE FROM sold_history WHERE id = ?', [productId], (err) => {
                    if (err) return res.status(500).json({ error: err.message });
                    res.json({ message: 'Product deleted from history successfully' });
                });
            });
        }
    });
});

app.put('/api/products/:id/status', (req, res) => {
    const { status, userId } = req.body;
    const productId = req.params.id;

    // First, verify ownership
    const verifyQuery = 'SELECT user_id FROM products WHERE id = ?';
    db.query(verifyQuery, [productId], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (results.length === 0) return res.status(404).json({ error: 'Product not found' });
        
        console.log(`[Status Update] Verifying ownership: DB user_id=${results[0].user_id} (type: ${typeof results[0].user_id}), Request userId=${userId} (type: ${typeof userId})`);
        
        if (results[0].user_id != userId) {
            console.error(`[Status Update] Ownership mismatch for product ${productId}`);
            return res.status(403).json({ error: 'Forbidden: You do not own this product' });
        }

        // If ownership is verified, proceed with update
        const updateQuery = status === 'sold' 
            ? 'UPDATE products SET status = ?, sold_at = CURRENT_TIMESTAMP WHERE id = ?'
            : 'UPDATE products SET status = ?, sold_at = NULL WHERE id = ?';
            
        db.query(updateQuery, [status, productId], (err, updateResult) => {
            if (err) return res.status(500).json({ error: err.message });
            
            console.log(`[Status Update] Product ${productId} status changed to ${status}`);
            
            // Get the price of the product to return it to the frontend for confirmation
            db.query('SELECT price FROM products WHERE id = ?', [productId], (err, priceResults) => {
                const revenueAdded = priceResults.length > 0 ? priceResults[0].price : 0;

                // Increment user's total_sold if product is marked as sold
                if (status === 'sold') {
                    db.query('UPDATE users SET total_sold = total_sold + 1 WHERE id = ?', [userId], (err) => {
                        if (err) console.error('Error incrementing user total_sold:', err);
                        res.json({ 
                            message: 'Product status updated successfully and user sales incremented',
                            revenue_added: revenueAdded
                        });
                    });
                } else {
                    res.json({ message: 'Product status updated successfully', revenue_added: 0 });
                }
            });
        });
    });
});

// Reset User Sales Analytics
app.post('/api/user/reset-sales/:userId', (req, res) => {
    const { userId } = req.params;
    console.log(`[API] Resetting sales for user: ${userId}`);
    
    // 1. Reset total_sold in users table
    const resetUserQuery = 'UPDATE users SET total_sold = 0 WHERE id = ?';
    db.promise().query(resetUserQuery, [userId])
        .then(() => {
            // 2. Return sold products to 'available' status in products table
            const resetProductsQuery = "UPDATE products SET status = 'available', sold_at = NULL WHERE user_id = ? AND status = 'sold'";
            return db.promise().query(resetProductsQuery, [userId]);
        })
        .then(() => {
            // 3. Clear sold_history for this user
            const clearHistoryQuery = 'DELETE FROM sold_history WHERE user_id = ?';
            return db.promise().query(clearHistoryQuery, [userId]);
        })
        .then(() => {
            console.log(`[API] Successfully reset sales for user: ${userId}`);
            res.json({ success: true, message: 'Sales reset successfully' });
        })
        .catch((err) => {
            console.error('[API ERROR] Reset Sales:', err);
            res.status(500).json({ success: false, error: err.message });
        });
});

// --- Requests Endpoints ---

app.get('/api/requests', (req, res) => {
    const query = 'SELECT requests.*, users.full_name as requester_name FROM requests LEFT JOIN users ON requests.user_id = users.id ORDER BY requests.created_at DESC';
    db.query(query, (err, results) => {
        if (err) {
            console.error('Error fetching requests:', err);
            return res.status(500).json({ error: err.message });
        }
        // If requester_name is null (user deleted), provide a fallback
        const processedResults = results.map(r => ({
            ...r,
            requester_name: r.requester_name || 'Anonymous User'
        }));
        res.json(processedResults);
    });
});

app.post('/api/requests', async (req, res) => {
    try {
        const { user_id, part_name, details, category, phone, image } = req.body;
        const userId = user_id;

        if (!userId || !part_name || !phone) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        // 2. Limit check: 2 requests per 24 hours
        const [limitResults] = await db.promise().query('SELECT COUNT(*) as count FROM requests WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 DAY', [userId]);

        if (limitResults[0].count >= 2) {
            return res.status(429).json({
                error: 'Limit reached',
                message_ar: 'لقد وصلت للحد الأقصى المسموح به (طلبان خلال 24 ساعة). يرجى الانتظار لتتمكن من إضافة طلب جديد.',
                message_en: 'You have reached the limit (2 requests per 24 hours). Please wait before posting again.'
            });
        }

        const query = 'INSERT INTO requests (user_id, part_name, details, category, phone, location, image) VALUES (?, ?, ?, ?, ?, ?, ?)';
        await db.promise().query(query, [userId, part_name, details, category, phone, null, image || null]);
        
        res.status(201).json({ message: 'Request posted successfully' });
    } catch (err) {
        console.error('Error posting request:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

app.delete('/api/requests/:id', (req, res) => {
    const { userId } = req.body;
    const requestId = req.params.id;
    
    // Ownership check
    db.query('SELECT user_id FROM requests WHERE id = ?', [requestId], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (results.length === 0) return res.status(404).json({ error: 'Request not found' });
        if (results[0].user_id !== userId) return res.status(403).json({ error: 'Forbidden' });

        db.query('DELETE FROM requests WHERE id = ?', [requestId], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Request deleted successfully' });
        });
    });
});

// --- Favorites Endpoints ---

app.get('/api/favorites/:userId', (req, res) => {
    const { userId } = req.params;
    const query = 'SELECT product_id FROM favorites WHERE user_id = ?';
    db.query(query, [userId], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results.map(row => row.product_id));
    });
});

app.post('/api/favorites', (req, res) => {
    const { userId, productId } = req.body;
    const query = 'INSERT IGNORE INTO favorites (user_id, product_id) VALUES (?, ?)';
    db.query(query, [userId, productId], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: 'Added to favorites' });
    });
});

app.delete('/api/favorites/:userId/:productId', (req, res) => {
    const { userId, productId } = req.params;
    const query = 'DELETE FROM favorites WHERE user_id = ? AND product_id = ?';
    db.query(query, [userId, productId], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Removed from favorites' });
    });
});

// --- Sales Analytics Endpoint ---
app.get('/api/analytics/sales/:userId', async (req, res) => {
    const { userId } = req.params;
    try {
        // 1. Monthly Trends (Revenue and Count)
        const monthlyQuery = `
            SELECT 
                DATE_FORMAT(sold_at, '%Y-%m') as month, 
                COUNT(*) as count,
                SUM(price) as revenue
            FROM (
                SELECT sold_at, price FROM products WHERE user_id = ? AND status = 'sold' AND sold_at IS NOT NULL
                UNION ALL
                SELECT sold_at, price FROM sold_history WHERE user_id = ? AND sold_at IS NOT NULL
            ) combined_sales
            GROUP BY month
            ORDER BY month ASC
            LIMIT 12
        `;
        const [monthlyData] = await db.promise().query(monthlyQuery, [userId, userId]);

        // 2. Category Distribution
        const categoryQuery = `
            SELECT 
                category, 
                COUNT(*) as count,
                SUM(price) as revenue
            FROM (
                SELECT category, price FROM products WHERE user_id = ? AND status = 'sold'
                UNION ALL
                SELECT category, price FROM sold_history WHERE user_id = ?
            ) cat_sales
            GROUP BY category
            ORDER BY revenue DESC
        `;
        const [categoryData] = await db.promise().query(categoryQuery, [userId, userId]);

        // 3. Lifetime Stats - FIXED: Summing actual prices of sold items
        const statsQuery = `
            SELECT 
                COUNT(*) as total_sold,
                COALESCE(SUM(price), 0) as total_revenue,
                COALESCE(AVG(price), 0) as avg_price
            FROM (
                SELECT price FROM products WHERE user_id = ? AND status = 'sold'
                UNION ALL
                SELECT price FROM sold_history WHERE user_id = ?
            ) lifetime
        `;
        
        console.log(`[Analytics] Debugging for user: ${userId}`);
        
        // Debug: Check ALL products for this user to see statuses
        const [allProdCheck] = await db.promise().query('SELECT id, name_en, price, status, user_id, sold_at FROM products WHERE user_id = ?', [userId]);
        console.log(`[Analytics Debug] ALL Products for user ${userId}:`, allProdCheck);
        
        // Debug: Check if there are ANY sold products in the whole database
        const [anySoldCheck] = await db.promise().query('SELECT id, user_id, status FROM products WHERE status = "sold" LIMIT 5');
        console.log(`[Analytics Debug] Any sold products in DB?`, anySoldCheck);

        // Debug: Check products table specifically for sold items
        const [prodCheck] = await db.promise().query('SELECT id, name_en, price, status, user_id, sold_at FROM products WHERE user_id = ? AND status = "sold"', [userId]);
        console.log(`[Analytics Debug] Products Table Sold items for user ${userId}:`, prodCheck);

        // Debug: Check history table
        const [histCheck] = await db.promise().query('SELECT id, name_en, price, status, user_id, sold_at FROM sold_history WHERE user_id = ?', [userId]);
        console.log(`[Analytics Debug] Sold History items for user ${userId}:`, histCheck);

        const [statsRows] = await db.promise().query(statsQuery, [userId, userId]);
        const stats = statsRows[0] || { total_sold: 0, total_revenue: 0, avg_price: 0 };
        
        // Explicitly convert types to avoid frontend issues with strings
        const lifetimeStats = {
            total_sold: Number(stats.total_sold || 0),
            total_revenue: parseFloat(stats.total_revenue || 0),
            avg_price: parseFloat(stats.avg_price || 0)
        };
        
        console.log(`[Analytics] Final Stats for user ${userId}:`, lifetimeStats);

        res.json({
            monthly: monthlyData.map(m => ({
                month: m.month,
                count: Number(m.count),
                revenue: parseFloat(m.revenue)
            })),
            categories: categoryData.map(c => ({
                category: c.category,
                count: Number(c.count),
                revenue: parseFloat(c.revenue)
            })),
            stats: lifetimeStats
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Cron / Manual Trigger: Archive Sold Products ---
// This allows external services like cron-job.org to trigger the task 
// especially on free hostings where the server might sleep.
app.get('/api/cron/archive', async (req, res) => {
    try {
        await archiveOldSoldProducts();
        res.json({ success: true, message: 'Archive task executed successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to run archive task', details: err.message });
    }
});

// Serve static files (After API routes)
app.use(express.static('.'));

// 404 Handler
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error('[GLOBAL ERROR]:', err);
    res.status(500).json({ 
        error: 'Internal Server Error',
        message: err.message
    });
});

if (process.env.NODE_ENV !== 'production') {
    app.listen(port, () => {
        console.log(`Server running at http://localhost:${port}`);
    });
}

// Export the app for Vercel
module.exports = app;

// Error handling for local development server
// (Note: Vercel handles its own server events)
    if (err.code === 'EADDRINUSE') {
        console.error(`\n❌ Error: Port ${port} is already being used!`);
        console.error(`💡 Solution: Run this command in your PowerShell to fix it:\n`);
        console.error(`   Get-NetTCPConnection -LocalPort ${port} | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }\n`);
        process.exit(1);
    } else {
        throw err;
    }
});
