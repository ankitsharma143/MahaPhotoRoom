/* MAHA PHOTO STUDIO - IndexedDB Local Project Persistence, Autosave & Style Clipboard */
window.MahaStorage = (function() {
  const DB_NAME = 'MahaPhotoStudioDB';
  const STORE = 'projects';
  const DB_VER = 1;
  let memFallback = [];

  function openDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
      try {
        const req = indexedDB.open(DB_NAME, DB_VER);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (e) {
        reject(e);
      }
    });
  }

  async function saveProject(projectObj) {
    const record = { ...projectObj, updatedAt: Date.now() };
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return true;
    } catch (_) {
      // Fallback to in-memory / localStorage if sandboxed
      const idx = memFallback.findIndex(p => p.id === record.id);
      if (idx >= 0) memFallback[idx] = record; else memFallback.unshift(record);
      try { localStorage.setItem('maha_projects_fallback', JSON.stringify(memFallback.slice(0, 6))); } catch (__) {}
      return true;
    }
  }

  async function listProjects() {
    try {
      const db = await openDB();
      const rows = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      return rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    } catch (_) {
      try {
        const raw = localStorage.getItem('maha_projects_fallback');
        if (raw) memFallback = JSON.parse(raw);
      } catch (__) {}
      return [...memFallback].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
  }

  async function getProject(id) {
    const list = await listProjects();
    return list.find(p => p.id === id) || null;
  }

  async function deleteProject(id) {
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return true;
    } catch (_) {
      memFallback = memFallback.filter(p => p.id !== id);
      try { localStorage.setItem('maha_projects_fallback', JSON.stringify(memFallback)); } catch (__) {}
      return true;
    }
  }

  // Copy/Paste Adjustment Style Recipe
  let copiedStyle = null;
  function copyStyle(adj) {
    copiedStyle = JSON.parse(JSON.stringify(adj));
    try { localStorage.setItem('maha_copied_style', JSON.stringify(copiedStyle)); } catch (_) {}
  }
  function pasteStyle() {
    if (copiedStyle) return JSON.parse(JSON.stringify(copiedStyle));
    try {
      const raw = localStorage.getItem('maha_copied_style');
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }

  return { saveProject, listProjects, getProject, deleteProject, copyStyle, pasteStyle };
})();
