const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'chiave_segreta_locale';
const UPLOAD_DIR = path.join(__dirname, 'uploads');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

// Crea le tabelle e aggiorna quelle esistenti senza perdere i dati
async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tracks (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      artist TEXT DEFAULT 'Sconosciuto',
      filename TEXT NOT NULL,
      cover_filename TEXT,
      duration INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
  await pool.query(`ALTER TABLE tracks ADD COLUMN IF NOT EXISTS cover_filename TEXT;`);
  await pool.query(`ALTER TABLE tracks ADD COLUMN IF NOT EXISTS duration INTEGER DEFAULT 0;`);
  console.log('Tabelle DB pronte');
}

// Configurazione upload per MP3 + Immagine di copertina
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || (file.fieldname === 'file' ? '.mp3' : '.jpg');
    const prefix = file.fieldname === 'cover' ? 'cover' : 'track';
    cb(null, `${prefix}-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'file') {
      const isMp3 = file.mimetype === 'audio/mpeg' || file.originalname.toLowerCase().endsWith('.mp3');
      return cb(isMp3 ? null : new Error('Sono ammessi solo file .mp3'), isMp3);
    }
    if (file.fieldname === 'cover') {
      const isImg = file.mimetype.startsWith('image/');
      return cb(isImg ? null : new Error('La copertina deve essere un file immagine'), isImg);
    }
    cb(null, false);
  }
});

function auth(req, res, next) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : req.query.token;
  if (!token) return res.status(401).json({ error: 'Token mancante' });

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Token non valido' });
  }
}

// --- AUTH ---
app.post('/api/auth/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username e password obbligatori' });

  try {
    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username',
      [username, hash]
    );
    const user = result.rows[0];
    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ token, user });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Username già esistente' });
    res.status(500).json({ error: 'Errore registrazione' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  const result = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
  const user = result.rows[0];

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: 'Credenziali errate' });
  }
  const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: { id: user.id, username: user.username } });
});

// --- BRANI ---
app.get('/api/tracks', auth, async (req, res) => {
  const result = await pool.query(
    `SELECT id, title, artist, duration, (cover_filename IS NOT NULL) AS has_cover, created_at
     FROM tracks WHERE user_id = $1 ORDER BY created_at DESC`,
    [req.user.id]
  );
  res.json(result.rows);
});

app.post(
  '/api/tracks',
  auth,
  upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'cover', maxCount: 1 }
  ]),
  async (req, res) => {
    const mp3File = req.files?.file?.[0];
    const coverFile = req.files?.cover?.[0];

    if (!mp3File) return res.status(400).json({ error: 'File MP3 obbligatorio' });

    const title = req.body.title?.trim() || path.parse(mp3File.originalname).name;
    const artist = req.body.artist?.trim() || 'Sconosciuto';
    const duration = Math.max(0, parseInt(req.body.duration, 10) || 0);

    const result = await pool.query(
      `INSERT INTO tracks (user_id, title, artist, filename, cover_filename, duration)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, title, artist, duration, (cover_filename IS NOT NULL) AS has_cover, created_at`,
      [req.user.id, title, artist, mp3File.filename, coverFile ? coverFile.filename : null, duration]
    );
    res.status(201).json(result.rows[0]);
  }
);

app.get('/api/tracks/:id/cover', auth, async (req, res) => {
  const result = await pool.query(
    'SELECT cover_filename FROM tracks WHERE id = $1 AND user_id = $2',
    [req.params.id, req.user.id]
  );
  const cover = result.rows[0]?.cover_filename;
  if (!cover) return res.status(404).end();

  const coverPath = path.join(UPLOAD_DIR, cover);
  if (!fs.existsSync(coverPath)) return res.status(404).end();
  res.sendFile(coverPath);
});

app.get('/api/tracks/:id/stream', auth, async (req, res) => {
  const result = await pool.query(
    'SELECT filename FROM tracks WHERE id = $1 AND user_id = $2',
    [req.params.id, req.user.id]
  );
  if (!result.rows[0]) return res.status(404).json({ error: 'Brano non trovato' });

  const filePath = path.join(UPLOAD_DIR, result.rows[0].filename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File mancante su disco' });

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
    const start = parseInt(startStr, 10);
    const end = endStr ? parseInt(endStr, 10) : fileSize - 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': 'audio/mpeg'
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': 'audio/mpeg'
    });
    fs.createReadStream(filePath).pipe(res);
  }
});

// Gestione errori upload (es. estensione non valida)
app.use((err, req, res, next) => {
  res.status(400).json({ error: err.message || 'Errore nella richiesta' });
});

initDb()
  .then(() => app.listen(PORT, () => console.log(`Backend in ascolto sulla porta ${PORT}`)))
  .catch((err) => {
    console.error('Errore connessione DB:', err);
    process.exit(1);
  });