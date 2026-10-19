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
    if (parsed?.org && parsed?.project && parsed?.pat) {
      return {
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

export function clearActiveSession() {
  inMemorySession = null;
  try {
    localStorage.clear();
    sessionStorage.clear();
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
  clearActiveSession();
}

export function buildAdoHeaders(auth) {
  const session = auth || loadActiveSession();
  if (!session) return {};
  return {
    'x-ado-org': encodeURIComponent(session.org || ''),
    'x-ado-project': encodeURIComponent(session.project || ''),
    'x-ado-pat': session.pat || '',
  };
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

