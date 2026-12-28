export const GDRIVE_APPS_SCRIPT_SOURCE = `/**
 * NekoRef — Google Drive 私有同步脚本 (Google Apps Script)
 *
 * 部署步骤：
 * 1. 打开 https://script.google.com/ 新建项目，清空默认代码并完整粘贴本脚本。
 * 2. 修改下方 TOKEN 为你自己喜欢的访问口令（必须与 NekoRef 设置里一致）。
 * 3. 点击右上角「部署」→「新建部署」→ 类型选「网页应用 (Web app)」：
 *    - 执行身份：我 (Me)
 *    - 谁可以访问：所有人 (Anyone)
 * 4. 授权后复制生成的 https://script.google.com/macros/s/.../exec 链接，
 *    填入 NekoRef「设置 → Google Drive 谷歌云盘跨网同步」即可！
 */

const TOKEN = 'nekoref-2026';
const ROOT_FOLDER_NAME = 'NekoRef';
const UPLOADS_FOLDER_NAME = 'uploads';
const STATE_FILE_NAME = 'nekoref-sync-state.json';

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateFolder(parent, name) {
  const iter = parent.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parent.createFolder(name);
}

function getFolders() {
  const root = getOrCreateFolder(DriveApp.getRootFolder(), ROOT_FOLDER_NAME);
  const uploads = getOrCreateFolder(root, UPLOADS_FOLDER_NAME);
  return { root, uploads };
}

function sanitizeName(name) {
  return String(name || 'image')
    .replace(/[\\\\/:*?"<>|\\s]+/g, '_')
    .slice(0, 60);
}

function findBlobFile(uploadsFolder, blobId) {
  const prefix = blobId + '__';
  const files = uploadsFolder.getFiles();
  while (files.hasNext()) {
    const f = files.next();
    if (f.getName().indexOf(prefix) === 0 && !f.isTrashed()) {
      return f;
    }
  }
  return null;
}

function listBlobIds(uploadsFolder) {
  const ids = [];
  const files = uploadsFolder.getFiles();
  while (files.hasNext()) {
    const f = files.next();
    if (f.isTrashed()) continue;
    const name = f.getName();
    const sep = name.indexOf('__');
    if (sep > 0) ids.push(name.slice(0, sep));
  }
  return ids;
}

function readState(rootFolder) {
  const iter = rootFolder.getFilesByName(STATE_FILE_NAME);
  if (!iter.hasNext()) {
    return { boards: [], favorites: [], uploads: [], updatedAt: 0 };
  }
  try {
    return JSON.parse(iter.next().getBlob().getDataAsString('UTF-8'));
  } catch (err) {
    return { boards: [], favorites: [], uploads: [], updatedAt: 0 };
  }
}

function writeState(rootFolder, stateObj) {
  const content = JSON.stringify(stateObj);
  const iter = rootFolder.getFilesByName(STATE_FILE_NAME);
  if (iter.hasNext()) {
    iter.next().setContent(content);
  } else {
    rootFolder.createFile(STATE_FILE_NAME, content, MimeType.PLAIN_TEXT);
  }
}

function doGet() {
  return jsonOut({ ok: true, service: 'NekoRef Google Drive Sync' });
}

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!TOKEN || payload.token !== TOKEN) {
      return jsonOut({ ok: false, error: '口令错误，请检查 NekoRef 与脚本里的 TOKEN 是否一致' });
    }

    const action = payload.action;
    const { root, uploads } = getFolders();

    if (action === 'ping') {
      const ids = listBlobIds(uploads);
      return jsonOut({
        ok: true,
        folderName: ROOT_FOLDER_NAME,
        folderUrl: root.getUrl(),
        uploadCount: ids.length,
      });
    }

    if (action === 'getState') {
      return jsonOut({
        ok: true,
        state: readState(root),
        blobIds: listBlobIds(uploads),
      });
    }

    if (action === 'putState') {
      const state = {
        boards: Array.isArray(payload.boards) ? payload.boards : [],
        favorites: Array.isArray(payload.favorites) ? payload.favorites : [],
        uploads: Array.isArray(payload.uploads) ? payload.uploads : [],
        updatedAt: Number(payload.updatedAt) || Date.now(),
      };
      writeState(root, state);
      return jsonOut({ ok: true, updatedAt: state.updatedAt });
    }

    if (action === 'uploadBlob') {
      const blobId = String(payload.blobId || '').trim();
      if (!/^[a-zA-Z0-9_-]{3,80}$/.test(blobId)) {
        return jsonOut({ ok: false, error: '无效的 blobId' });
      }
      const existing = findBlobFile(uploads, blobId);
      if (existing) {
        return jsonOut({ ok: true, skipped: true, blobId, fileId: existing.getId() });
      }
      const mimeType = String(payload.mimeType || 'image/png');
      const safeName = sanitizeName(payload.name || 'image');
      const bytes = Utilities.base64Decode(String(payload.base64 || ''));
      const blob = Utilities.newBlob(bytes, mimeType, blobId + '__' + safeName);
      const created = uploads.createFile(blob);
      return jsonOut({ ok: true, blobId, fileId: created.getId(), size: bytes.length });
    }

    if (action === 'downloadBlob') {
      const blobId = String(payload.blobId || '').trim();
      const file = findBlobFile(uploads, blobId);
      if (!file) {
        return jsonOut({ ok: false, error: '未找到云端文件：' + blobId });
      }
      const b = file.getBlob();
      return jsonOut({
        ok: true,
        blobId,
        mimeType: b.getContentType() || 'image/png',
        base64: Utilities.base64Encode(b.getBytes()),
      });
    }

    return jsonOut({ ok: false, error: '未知操作: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}`
