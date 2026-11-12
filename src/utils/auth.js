const ACTIVE_SESSION_KEY = 'ado_sprint_active_session_v1';
const REMEMBERED_CREDS_KEY = 'ado_sprint_remembered_creds_v1';

let inMemorySession = null;

export function loadActiveSession() {
  if (inMemorySession) return inMemorySession;
  try {
    const raw =
      localStorage.getItem(ACTIVE_SESSION_KEY) ||
      sessionStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.mode === 'csv' && parsed?.csvData) {
      return parsed;
    }
    if (parsed?.mode === 'code' && parsed?.org && parsed?.project) {
      return {
        mode: 'code',
        org: String(parsed.org).trim(),
        project: String(parsed.project).trim(),
        code: parsed.code || '',
        pat: '',
      };
    }
    if (parsed?.org && parsed?.project && parsed?.pat) {
      return {
        mode: 'ado',
        org: String(parsed.org).trim(),
        project: String(parsed.project).trim(),
        pat: String(parsed.pat).trim(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveActiveSession({ org, project, pat }, remember = true) {
  const clean = {
    mode: 'ado',
    org: String(org || '').trim(),
    project: String(project || '').trim(),
    pat: String(pat || '').trim(),
    savedAt: new Date().toISOString(),
  };
  inMemorySession = clean;
  try {
    if (remember) {
      localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(clean));
      localStorage.setItem(REMEMBERED_CREDS_KEY, JSON.stringify(clean));
    } else {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      localStorage.removeItem(REMEMBERED_CREDS_KEY);
      sessionStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(clean));
    }
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function saveCodeSession({ org, project, code }, remember = true) {
  const clean = {
    mode: 'code',
    org: String(org || '').trim(),
    project: String(project || '').trim(),
    code: String(code || '').trim(),
    pat: '',
    savedAt: new Date().toISOString(),
  };
  inMemorySession = clean;
  try {
    if (remember) {
      localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(clean));
      localStorage.setItem(REMEMBERED_CREDS_KEY, JSON.stringify(clean));
    } else {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      localStorage.removeItem(REMEMBERED_CREDS_KEY);
      sessionStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(clean));
    }
  } catch {
    // ignore
  }
  return clean;
}

export function saveCsvSession(csvData) {
  const clean = {
    mode: 'csv',
    org: csvData.org || 'CSV Workspace',
    project: csvData.project || 'CSV Sprint',
    csvData,
    savedAt: new Date().toISOString(),
  };
  inMemorySession = clean;
  try {
    sessionStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors for large CSVs
  }
  return clean;
}

export function clearActiveSession() {
  inMemorySession = null;
  try {
    localStorage.removeItem(ACTIVE_SESSION_KEY);
    sessionStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function loadRememberedCreds() {
  try {
    const raw = localStorage.getItem(REMEMBERED_CREDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      org: String(parsed?.org || '').trim(),
      project: String(parsed?.project || '').trim(),
      pat: String(parsed?.pat || '').trim(),
    };
  } catch {
    return null;
  }
}

export function clearRememberedCreds() {
  inMemorySession = null;
  try {
    localStorage.removeItem(ACTIVE_SESSION_KEY);
    localStorage.removeItem(REMEMBERED_CREDS_KEY);
    sessionStorage.removeItem(ACTIVE_SESSION_KEY);
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    // ignore
  }
}

export function buildAdoHeaders(auth) {
  const session = auth || loadActiveSession();
  if (!session || session.mode === 'csv') return {};
  const headers = {};
  if (session.org) headers['x-ado-org'] = encodeURIComponent(session.org);
  if (session.project)
    headers['x-ado-project'] = encodeURIComponent(session.project);
  if (session.pat) headers['x-ado-pat'] = session.pat;
  if (session.code) headers['x-access-code'] = session.code;
  return headers;
}

export async function apiFetch(url, options = {}, authOverride = null) {
  const headers = {
    ...buildAdoHeaders(authOverride),
    ...(options.headers || {}),
  };
  const res = await fetch(url, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(
      data.error || `Request failed with status ${res.status}`
    );
  }
  return data;
}

export async function copyTextToClipboard(text) {
  if (!text) return false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for mobile/tablet or non-HTTPS contexts
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
