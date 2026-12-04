import { useState, useEffect, useRef } from 'react';
import './App.css';

function formatTime(seconds) {
  if (!seconds || isNaN(seconds) || seconds <= 0) return '--:--';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function SpotifyIcon({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="#1db954">
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.58 14.42c-.18.3-.56.4-.86.21-2.36-1.44-5.33-1.77-8.83-.97-.34.08-.68-.13-.76-.47-.08-.34.13-.68.47-.76 3.83-.87 7.12-.5 9.77 1.12.3.19.39.57.21.87zm1.22-2.72c-.23.37-.71.49-1.08.26-2.7-1.66-6.82-2.14-10.01-1.17-.42.13-.86-.11-.99-.52-.13-.42.11-.86.52-.99 3.65-1.11 8.19-.57 11.3 1.34.37.23.49.71.26 1.08zm.1-2.83c-3.24-1.92-8.58-2.1-11.67-1.16-.5.15-1.02-.13-1.17-.62-.15-.5.13-1.02.62-1.17 3.55-1.08 9.45-.87 13.18 1.35.45.27.59.84.33 1.29-.26.44-.84.59-1.29.31z" />
    </svg>
  );
}

function MusicNoteIcon({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
    </svg>
  );
}

function PlayIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function PauseIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
    </svg>
  );
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [username, setUsername] = useState(localStorage.getItem('username') || '');

  // Pagine: auth ('login' | 'register') e app ('home' | 'upload')
  const [authView, setAuthView] = useState('login');
  const [page, setPage] = useState('home');

  // Form Auth
  const [formUser, setFormUser] = useState('');
  const [formPass, setFormPass] = useState('');
  const [error, setError] = useState('');

  // Brani e Player
  const [tracks, setTracks] = useState([]);
  const [currentTrack, setCurrentTrack] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const audioRef = useRef(null);

  // Form Upload
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [mp3File, setMp3File] = useState(null);
  const [mp3Duration, setMp3Duration] = useState(0);
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (token) fetchTracks();
  }, [token]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  async function fetchTracks() {
    const res = await fetch('/api/tracks', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.status === 401) return logout();
    if (res.ok) setTracks(await res.json());
  }

  async function handleAuth(e) {
    e.preventDefault();
    setError('');
    const endpoint = authView === 'register' ? '/api/auth/register' : '/api/auth/login';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: formUser, password: formPass })
    });
    const data = await res.json();
    if (!res.ok) return setError(data.error || 'Errore autenticazione');

    localStorage.setItem('token', data.token);
    localStorage.setItem('username', data.user.username);
    setToken(data.token);
    setUsername(data.user.username);
    setFormUser('');
    setFormPass('');
    setPage('home');
  }

  function logout() {
    if (audioRef.current) audioRef.current.pause();
    localStorage.clear();
    setToken('');
    setUsername('');
    setTracks([]);
    setCurrentTrack(null);
    setIsPlaying(false);
    setAuthView('login');
    setPage('home');
  }

  function handleSelectMp3(file) {
    setMp3File(file || null);
    setMp3Duration(0);
    if (!file) return;

    // Legge automaticamente la durata del file MP3 dal browser
    const tempUrl = URL.createObjectURL(file);
    const tempAudio = new Audio(tempUrl);
    tempAudio.addEventListener('loadedmetadata', () => {
      setMp3Duration(Math.round(tempAudio.duration || 0));
      URL.revokeObjectURL(tempUrl);
    });
  }

  function handleSelectCover(file) {
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverFile(file || null);
    setCoverPreview(file ? URL.createObjectURL(file) : '');
  }

  async function handleUpload(e) {
    e.preventDefault();
    if (!mp3File) return setError('Seleziona un file .mp3');
    setError('');
    setUploading(true);

    const formData = new FormData();
    formData.append('file', mp3File);
    if (coverFile) formData.append('cover', coverFile);
    if (title.trim()) formData.append('title', title.trim());
    if (artist.trim()) formData.append('artist', artist.trim());
    formData.append('duration', String(mp3Duration));

    const res = await fetch('/api/tracks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData
    });
    const data = await res.json();
    setUploading(false);

    if (!res.ok) return setError(data.error || 'Errore durante il caricamento');

    // Reset form e ritorno automatico alla Home
    setTitle('');
    setArtist('');
    setMp3File(null);
    setMp3Duration(0);
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverFile(null);
    setCoverPreview('');
    await fetchTracks();
    setPage('home');
  }

  function handlePlayTrack(track) {
    if (currentTrack?.id === track.id) {
      togglePlayPause();
      return;
    }
    setCurrentTrack(track);
    setCurrentTime(0);
    setAudioDuration(track.duration || 0);
    setTimeout(() => {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch(() => {});
      }
    }, 30);
  }

  function togglePlayPause() {
    if (!audioRef.current) return;
    if (audioRef.current.paused) {
      audioRef.current.play().catch(() => {});
    } else {
      audioRef.current.pause();
    }
  }

  function handleSeek(e) {
    if (!audioRef.current || !audioDuration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audioRef.current.currentTime = ratio * audioDuration;
    setCurrentTime(ratio * audioDuration);
  }

  function getCoverUrl(track) {
    if (!track?.has_cover) return null;
    return `/api/tracks/${track.id}/cover?token=${encodeURIComponent(token)}`;
  }

  // --- PAGINA LOGIN / REGISTRAZIONE ---
  if (!token) {
    const isRegister = authView === 'register';
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="brand-center">
            <SpotifyIcon size={46} />
            <h1>{isRegister ? 'Registrati su Spotify' : 'Accedi a Spotify'}</h1>
            <p>{isRegister ? 'Crea il tuo account per caricare i tuoi MP3' : 'Inserisci le tue credenziali per ascoltare la tua libreria'}</p>
          </div>

          {error && <div className="error-box">{error}</div>}

          <form onSubmit={handleAuth}>
            <div className="form-group">
              <label>Username</label>
              <input
                type="text"
                placeholder="Inserisci il tuo username"
                value={formUser}
                onChange={(e) => setFormUser(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label>Password</label>
              <input
                type="password"
                placeholder="Inserisci la password"
                value={formPass}
                onChange={(e) => setFormPass(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary btn-full" style={{ marginTop: 8 }}>
              {isRegister ? 'Crea account' : 'Accedi'}
            </button>
          </form>

          <div className="auth-divider" />

          <div className="auth-switch">
            <span>{isRegister ? 'Hai già un account?' : 'Non hai ancora un account?'}</span>
            <button
              type="button"
              className="btn btn-outline btn-full"
              onClick={() => {
                setAuthView(isRegister ? 'login' : 'register');
                setError('');
              }}
            >
              {isRegister ? 'Vai al Login' : 'Registrati ora'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const progressPercent = audioDuration > 0 ? Math.min(100, (currentTime / audioDuration) * 100) : 0;

  return (
    <div className="app-shell">
      {/* NAVBAR */}
      <header className="topbar">
        <div className="brand-inline" onClick={() => { setPage('home'); setError(''); }}>
          <SpotifyIcon size={30} />
          <div><span>Spotify</span> Docker</div>
        </div>

        <div className="topbar-actions">
          {page === 'home' ? (
            <button className="btn btn-primary" onClick={() => { setPage('upload'); setError(''); }}>
              + Carica brano
            </button>
          ) : (
            <button className="btn btn-outline" onClick={() => { setPage('home'); setError(''); }}>
              ← Torna alla Home
            </button>
          )}
          <div className="user-pill">{username}</div>
          <button className="btn btn-outline" onClick={logout}>Esci</button>
        </div>
      </header>

      <main className="main-content">
        {/* PAGINA HOME */}
        {page === 'home' && (
          <>
            <div className="home-header">
              <div>
                <h2>I tuoi brani</h2>
                <p>{tracks.length} {tracks.length === 1 ? 'brano' : 'brani'} nella tua libreria</p>
              </div>
            </div>

            {tracks.length === 0 ? (
              <div className="empty-state">
                <h3>La tua libreria è ancora vuota</h3>
                <p>Carica il tuo primo file MP3 con copertina per iniziare ad ascoltare.</p>
                <button className="btn btn-primary" onClick={() => setPage('upload')}>
                  + Carica il tuo primo brano
                </button>
              </div>
            ) : (
              <div className="tracks-list">
                {tracks.map((t) => {
                  const isActive = currentTrack?.id === t.id;
                  const coverUrl = getCoverUrl(t);
                  return (
                    <div key={t.id} className={`track-rect ${isActive ? 'active' : ''}`}>
                      <div className="track-cover">
                        {coverUrl ? <img src={coverUrl} alt={t.title} /> : <MusicNoteIcon size={24} />}
                      </div>

                      <div className="track-meta">
                        <div className="track-title">{t.title}</div>
                        <div className="track-artist">{t.artist}</div>
                      </div>

                      <div className="track-duration">{formatTime(t.duration)}</div>

                      <button
                        className="play-circle"
                        title={isActive && isPlaying ? 'Pausa' : 'Riproduci'}
                        onClick={() => handlePlayTrack(t)}
                      >
                        {isActive && isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* PAGINA CARICA BRANO */}
        {page === 'upload' && (
          <div className="upload-card">
            <div className="upload-header">
              <h2>Carica un nuovo brano</h2>
            </div>

            {error && <div className="error-box">{error}</div>}

            <form onSubmit={handleUpload}>
              <div className="form-group">
                <label>Nome del brano</label>
                <input
                  type="text"
                  placeholder="Es. Blinding Lights"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>Artista</label>
                <input
                  type="text"
                  placeholder="Es. The Weeknd"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>File audio (.mp3)</label>
                <label className="file-drop">
                  <div className="cover-preview">
                    <MusicNoteIcon size={24} />
                  </div>
                  <div className="file-info">
                    {mp3File ? mp3File.name : 'Clicca per scegliere un file MP3'}
                    <small>
                      {mp3File
                        ? `Durata rilevata: ${formatTime(mp3Duration)}`
                        : 'Formato supportato: .mp3'}
                    </small>
                  </div>
                  <input
                    type="file"
                    accept=".mp3,audio/mpeg"
                    onChange={(e) => handleSelectMp3(e.target.files[0])}
                  />
                </label>
              </div>

              <div className="form-group">
                <label>Immagine di copertina (opzionale)</label>
                <label className="file-drop">
                  <div className="cover-preview">
                    {coverPreview ? <img src={coverPreview} alt="Anteprima" /> : <MusicNoteIcon size={22} />}
                  </div>
                  <div className="file-info">
                    {coverFile ? coverFile.name : 'Clicca per scegliere una copertina'}
                    <small>JPG, PNG o WEBP</small>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleSelectCover(e.target.files[0])}
                  />
                </label>
              </div>

              <button type="submit" className="btn btn-primary btn-full" disabled={uploading} style={{ marginTop: 10 }}>
                {uploading ? 'Caricamento in corso...' : 'Carica brano'}
              </button>
            </form>
          </div>
        )}
      </main>

      {/* AUDIO NASCOSTO + PLAYER BAR MINIATURA IN BASSO */}
      {currentTrack && (
        <>
          <audio
            ref={audioRef}
            src={`/api/tracks/${currentTrack.id}/stream?token=${encodeURIComponent(token)}`}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => setIsPlaying(false)}
            onTimeUpdate={(e) => setCurrentTime(e.target.currentTime)}
            onLoadedMetadata={(e) => setAudioDuration(e.target.duration || currentTrack.duration || 0)}
          />

          <footer className="player-bar">
            <div className="player-left">
              <div className="player-thumb">
                {getCoverUrl(currentTrack) ? (
                  <img src={getCoverUrl(currentTrack)} alt={currentTrack.title} />
                ) : (
                  <MusicNoteIcon size={22} />
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="player-track-name">{currentTrack.title}</div>
                <div className="player-track-artist">{currentTrack.artist}</div>
              </div>
            </div>

            <div className="player-center">
              <button className="player-play-btn" onClick={togglePlayPause}>
                {isPlaying ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
              </button>

              <div className="progress-row">
                <span className="time-label">{formatTime(currentTime)}</span>
                <div className="progress-track" onClick={handleSeek}>
                  <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>
                <span className="time-label">{formatTime(audioDuration)}</span>
              </div>
            </div>

            <div className="player-right">
              <span style={{ fontSize: '0.82rem' }}>Vol</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.02"
                value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                className="volume-slider"
              />
            </div>
          </footer>
        </>
      )}
    </div>
  );
}