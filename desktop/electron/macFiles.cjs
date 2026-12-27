const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const HOME_DIR = fs.realpathSync(os.homedir());

const MIME_MAP = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.js': 'text/javascript',
  '.jsx': 'text/javascript',
  '.ts': 'text/typescript',
  '.py': 'text/x-python',
  '.zip': 'application/zip',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function guessMime(name) {
  return MIME_MAP[path.extname(String(name || '')).toLowerCase()] || 'application/octet-stream';
}

/**
 * Resolves a relative path strictly inside os.homedir() — blocks path traversal
 * and symlinks escaping the user's home folder.
 */
function resolveSafeHomePath(relativePath = '') {
  const cleaned = String(relativePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\.\./g, '');
  const candidate = cleaned ? path.resolve(HOME_DIR, cleaned) : HOME_DIR;
  let real;
  try {
    real = fs.realpathSync(candidate);
  } catch {
    return null;
  }
  if (real !== HOME_DIR && !real.startsWith(HOME_DIR + path.sep)) {
    return null;
  }
  return real;
}

function getShortcuts() {
  return ['Home', 'Desktop', 'Documents', 'Downloads', 'Pictures', 'Movies', 'Music'].filter((name) => {
    if (name === 'Home') return true;
    try {
      const p = path.join(HOME_DIR, name);
      return fs.existsSync(p) && fs.statSync(p).isDirectory();
    } catch {
      return false;
    }
  });
}

function listMacFolder(relativePath = '') {
  const target = resolveSafeHomePath(relativePath);
  if (!target) {
    return {
      allowed: true,
      path: '',
      parentPath: '',
      hasParent: false,
      shortcuts: getShortcuts(),
      entries: [],
      error: 'Folder not found or outside home directory',
    };
  }

  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    return { allowed: true, path: '', parentPath: '', hasParent: false, shortcuts: getShortcuts(), entries: [], error: 'Cannot access folder' };
  }
  if (!stat.isDirectory()) {
    return { allowed: true, path: '', parentPath: '', hasParent: false, shortcuts: getShortcuts(), entries: [], error: 'Not a folder' };
  }

  const rel = target === HOME_DIR ? '' : path.relative(HOME_DIR, target).replace(/\\/g, '/');
  const parentRel = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';

  let rawNames = [];
  try {
    rawNames = fs.readdirSync(target).filter((n) => !n.startsWith('.') && n !== 'Library');
  } catch (err) {
    const friendly = err.code === 'EPERM' || err.code === 'EACCES'
      ? `macOS blocked access to "${rel || 'folder'}". Allow it in System Settings → Privacy & Security → Files and Folders (enable Terminal / DroidLink).`
      : err.message;
    return {
      allowed: true,
      path: rel,
      parentPath: parentRel,
      hasParent: Boolean(rel),
      shortcuts: getShortcuts(),
      entries: [],
      error: friendly,
    };
  }

  const items = [];
  for (const name of rawNames) {
    const full = path.join(target, name);
    try {
      const st = fs.statSync(full);
      const itemRel = path.relative(HOME_DIR, full).replace(/\\/g, '/');
      items.push({
        name,
        path: itemRel,
        isDir: st.isDirectory(),
        size: st.isFile() ? st.size : 0,
        modified: st.mtimeMs || 0,
        mimeType: st.isDirectory() ? 'inode/directory' : guessMime(name),
      });
    } catch {
      // Skip unreadable entries (e.g. broken symlinks)
    }
  }

  items.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  return {
    allowed: true,
    path: rel,
    parentPath: parentRel,
    hasParent: Boolean(rel),
    shortcuts: getShortcuts(),
    entries: items.slice(0, 500),
  };
}

function getMacBatteryInfo() {
  return new Promise((resolve) => {
    if (process.platform !== 'darwin') {
      resolve({ batteryLevel: -1, charging: false });
      return;
    }
    execFile('pmset', ['-g', 'batt'], { timeout: 2000 }, (_err, stdout) => {
      const text = String(stdout || '');
      const pctMatch = text.match(/(\d+)%/);
      const charging = /charging|AC Power|charged/i.test(text);
      resolve({
        batteryLevel: pctMatch ? Number(pctMatch[1]) : -1,
        charging,
      });
    });
  });
}

function isImageFile(name) {
  return /\.(jpe?g|png|webp|gif|heic|bmp|tiff?)$/i.test(String(name || ''));
}

function createMacImagePreview(relativePath) {
  return new Promise((resolve) => {
    const fullPath = resolveSafeHomePath(relativePath);
    if (!fullPath || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      resolve({ ok: false, error: 'Image not found' });
      return;
    }
    const name = path.basename(fullPath);
    const stat = fs.statSync(fullPath);

    if (process.platform === 'darwin') {
      const tmpOut = path.join(os.tmpdir(), `droidlink_mac_prev_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);
      execFile('sips', ['-Z', '1280', '-s', 'format', 'jpeg', '-s', 'formatOptions', '78', fullPath, '--out', tmpOut], { timeout: 8000 }, (err) => {
        if (!err && fs.existsSync(tmpOut)) {
          try {
            const bytes = fs.readFileSync(tmpOut);
            fs.unlinkSync(tmpOut);
            resolve({
              ok: true,
              name,
              path: relativePath,
              size: stat.size,
              mimeType: 'image/jpeg',
              data: bytes.toString('base64'),
            });
            return;
          } catch {
            try { fs.unlinkSync(tmpOut); } catch {}
          }
        }
        // Fallback if sips failed on an already-small file
        if (stat.size <= 3 * 1024 * 1024) {
          try {
            resolve({
              ok: true,
              name,
              path: relativePath,
              size: stat.size,
              mimeType: guessMime(name),
              data: fs.readFileSync(fullPath).toString('base64'),
            });
            return;
          } catch {}
        }
        resolve({ ok: false, error: 'Preview unavailable for this image format' });
      });
      return;
    }

    if (stat.size <= 3 * 1024 * 1024) {
      try {
        resolve({
          ok: true,
          name,
          path: relativePath,
          size: stat.size,
          mimeType: guessMime(name),
          data: fs.readFileSync(fullPath).toString('base64'),
        });
        return;
      } catch (err) {
        resolve({ ok: false, error: err.message });
        return;
      }
    }
    resolve({ ok: false, error: 'Image too large for preview — tap Save to download' });
  });
}

module.exports = {
  resolveSafeHomePath,
  listMacFolder,
  guessMime,
  isImageFile,
  createMacImagePreview,
  getMacBatteryInfo,
};
