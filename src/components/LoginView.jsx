import React, { useState, useEffect, useRef } from 'react';
import {
  KeyRound,
  Building2,
  FolderKanban,
  Eye,
  EyeOff,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  ShieldCheck,
  Upload,
  FileSpreadsheet,
  ChevronDown,
  ChevronRight,
  Lock,
  Sparkles,
  Shield,
  Globe,
  Check,
} from 'lucide-react';
import logoImg from '../img/Logo.png';
import {
  loadRememberedCreds,
  saveActiveSession,
  saveCodeSession,
  saveCsvSession,
  clearActiveSession,
  clearRememberedCreds,
  apiFetch,
} from '../utils/auth.js';
import { parseUploadedCsvData } from '../utils/csvParser.js';
import { useI18n, LANG_STORAGE_KEY } from '../i18n/index.jsx';
import LanguageFlag from './LanguageFlag.jsx';

export default function LoginView({ onLoginSuccess }) {
  const { t, lang, setLang, languages, languageMeta } = useI18n();
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef(null);
  const remembered = loadRememberedCreds();

  const [enableAccessCode, setEnableAccessCode] = useState(() => {
    const viteEnv = String(
      import.meta.env?.VITE_ENABLE_ACCESS_CODE ?? ''
    ).trim().toLowerCase();
    // Default is false: ONLY show if explicitly set to true in env
    return viteEnv === 'true' || viteEnv === '1' || viteEnv === 'yes' || viteEnv === 'on';
  });

  const [loginMode, setLoginMode] = useState(() => {
    const viteEnv = String(
      import.meta.env?.VITE_ENABLE_ACCESS_CODE ?? ''
    ).trim().toLowerCase();
    const codeExplicitlyEnabled =
      viteEnv === 'true' || viteEnv === '1' || viteEnv === 'yes' || viteEnv === 'on';
    return codeExplicitlyEnabled ? 'code' : 'csv';
  });
  const [accessCode, setAccessCode] = useState('');
  const [showAccessCode, setShowAccessCode] = useState(false);

  const [org, setOrg] = useState(remembered?.org || '');
  const [project, setProject] = useState(remembered?.project || '');
  const [pat, setPat] = useState(remembered?.pat || '');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPat, setShowPat] = useState(false);

  // Hidden token section by default (unless user clicks to expand)
  const [showTokenSection, setShowTokenSection] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  const [hasRemembered, setHasRemembered] = useState(
    Boolean(remembered?.org || remembered?.project || remembered?.pat)
  );

  useEffect(() => {
    let isMounted = true;
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isMounted || !data) return;
        if (typeof data.enableAccessCode === 'boolean') {
          setEnableAccessCode(data.enableAccessCode);
          if (data.enableAccessCode) {
            setLoginMode((prev) => (prev === 'csv' ? 'code' : prev));
          } else {
            setLoginMode((prev) => (prev === 'code' ? 'csv' : prev));
          }
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handleClickOutside = (e) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target)) {
        setLangMenuOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [langMenuOpen]);

  useEffect(() => {
    const saved = loadRememberedCreds();
    if (saved) {
      setOrg(saved.org || '');
      setProject(saved.project || '');
      setPat(saved.pat || '');
      setHasRemembered(Boolean(saved.org || saved.project || saved.pat));
    }
  }, []);

  // Smart paste: if user pastes https://dev.azure.com/{org}/{project} into Organization field
  const handleOrgChange = (val) => {
    const trimmed = val.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      try {
        const u = new URL(trimmed);
        if (u.hostname.includes('dev.azure.com')) {
          const parts = u.pathname
            .split('/')
            .map((p) => decodeURIComponent(p).trim())
            .filter(Boolean);
          if (parts[0]) setOrg(parts[0]);
          if (parts[1] && !parts[1].startsWith('_')) setProject(parts[1]);
          return;
        }
      } catch {
        // fall through
      }
    }
    setOrg(val);
  };

  const handleCsvFile = async (file) => {
    if (!file) return;
    setError(null);
    setSubmitting(true);
    try {
      const text = await file.text();
      const parsed = parseUploadedCsvData(text, file.name);
      const savedSession = saveCsvSession(parsed);
      onLoginSuccess(savedSession, parsed.teams || []);
    } catch (err) {
      setError(
        err.message ||
          t('Unable to read the CSV file. Please check the column format.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleCsvFile(file);
    }
  };

  const handleSubmitCode = async (e) => {
    e.preventDefault();
    setError(null);
    const cleanCode = accessCode.trim();
    if (!cleanCode) {
      setError(t('Please enter an Access Code.'));
      return;
    }

    setSubmitting(true);
    try {
      let res = await fetch('/api/auth/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanCode }),
      });

      // Seamless fallback to /api/auth if /api/auth/code returns 404
      if (res.status === 404) {
        res = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: cleanCode }),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || t('Invalid Access Code. Please try again.'));
      }

      const codeSession = saveCodeSession(
        { org: data.org, project: data.project, code: cleanCode },
        rememberMe
      );

      // Fetch initial teams using the session
      const teamsRes = await apiFetch('/api/teams', {}, codeSession).catch(() => ({
        teams: [],
      }));
      onLoginSuccess(codeSession, teamsRes.teams || []);
    } catch (err) {
      setError(err.message || t('Error verifying Access Code.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitToken = async (e) => {
    e.preventDefault();
    setError(null);

    const cleanOrg = org.trim();
    const cleanProject = project.trim();
    const cleanPat = pat.trim();

    if (!cleanOrg || !cleanProject || !cleanPat) {
      setError(t('Please fill in Organization, Project, and Token (PAT).'));
      return;
    }

    setSubmitting(true);
    try {
      const creds = {
        org: cleanOrg,
        project: cleanProject,
        pat: cleanPat,
      };
      // Verify connection against Azure DevOps via /api/teams
      const data = await apiFetch('/api/teams', {}, creds);
      const saved = saveActiveSession(creds, rememberMe);
      onLoginSuccess(saved, data.teams || []);
    } catch (err) {
      setError(
        err.message ||
          t('Unable to connect to Azure DevOps. Please check your Organization, Project, and Token.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleClearSaved = () => {
    try {
      const savedLang = localStorage.getItem(LANG_STORAGE_KEY);
      localStorage.clear();
      sessionStorage.clear();
      if (savedLang) {
        localStorage.setItem(LANG_STORAGE_KEY, savedLang);
      }
    } catch {
      // ignore
    }
    clearRememberedCreds();
    clearActiveSession();
    setOrg('');
    setProject('');
    setPat('');
    setAccessCode('');
    setHasRemembered(false);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-canvas-soft text-ink flex flex-col justify-between">
      {/* Top Minimal Brand Bar */}
      <header className="border-b border-hairline bg-canvas">
        <div className="max-w-page mx-auto px-3.5 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src={logoImg}
              alt="MeowSprint Logo"
              className="w-8 h-8 rounded-xs object-contain bg-canvas shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-body-sm-strong text-ink tracking-tight">
                  MeowSprint
                </span>
                <span className="px-2 py-0.5 rounded-full bg-canvas-soft text-caption-mono text-body border border-hairline">
                  SPRINT ANALYTICS
                </span>
              </div>
              <p className="text-caption-mono text-mute truncate">
                {t('Upload Azure Boards CSV or connect with Read-Only PAT')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-caption-mono text-mute">
              <ShieldCheck className="w-4 h-4 text-link" />
              <span>{t('CSV Import & Read-Only Azure DevOps API')}</span>
            </div>

            {/* Subtle Language Switcher */}
            <div ref={langMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setLangMenuOpen((v) => !v)}
                aria-label={t('Language')}
                title={t('Language')}
                className="h-8 pl-1.5 pr-2.5 rounded-full bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption-mono text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LanguageFlag code={languageMeta.code} size={18} />
                <span>{languageMeta.short}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-mute transition-transform ${
                    langMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {langMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 z-50 w-44 bg-canvas rounded-md shadow-level-4 border border-hairline p-1 space-y-0.5">
                  {languages.map((item) => {
                    const active = lang === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => {
                          setLang(item.code);
                          setLangMenuOpen(false);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-xs text-left text-caption-mono flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary text-on-primary font-medium'
                            : 'text-body hover:bg-canvas-soft hover:text-ink'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <LanguageFlag code={item.code} size={18} />
                          <span>{item.nativeLabel}</span>
                        </span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Centered Entry Card */}
      <main className="flex-1 flex items-center justify-center px-3.5 sm:px-4 py-6 sm:py-12 relative overflow-hidden">
        <div className="absolute inset-0 vercel-hero-mesh pointer-events-none opacity-75" />

        <div className="relative w-full max-w-xl bg-canvas rounded-lg shadow-level-4 border border-hairline overflow-hidden">
          <div className="p-5 sm:p-8 border-b border-hairline bg-canvas">
            <div className="text-caption-mono uppercase text-mute">
              {t('MEOWSPRINT · WORKSPACE ENTRY')}
            </div>
            <h1 className="text-display-md text-ink mt-1.5">
              {t('Get started with MeowSprint.')}
            </h1>
            <p className="text-body-sm text-body mt-1">
              {enableAccessCode
                ? t('Sign in with your team Access Code or upload a CSV export from Azure Boards to view Sprint analytics right away.')
                : t('Upload a CSV export from Azure Boards or connect with an Azure DevOps PAT to view Sprint analytics right away.')}
            </p>

            {/* Login Mode Selector Pills */}
            <div className="mt-4 flex items-center gap-1.5 p-1 rounded-sm bg-canvas-soft border border-hairline">
              {enableAccessCode && (
                <button
                  type="button"
                  onClick={() => setLoginMode('code')}
                  className={`flex-1 py-1.5 px-3 rounded-xs text-caption-mono font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    loginMode === 'code'
                      ? 'bg-primary text-on-primary shadow-xs'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{t('Access Code')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setLoginMode('csv')}
                className={`flex-1 py-1.5 px-3 rounded-xs text-caption-mono font-medium flex items-center justify-center gap-1.5 transition-colors ${
                  loginMode === 'csv'
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'text-body hover:text-ink'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{t('Upload CSV')}</span>
              </button>

              <button
                type="button"
                onClick={() => setLoginMode('pat')}
                className={`flex-1 py-1.5 px-3 rounded-xs text-caption-mono font-medium flex items-center justify-center gap-1.5 transition-colors ${
                  loginMode === 'pat'
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'text-body hover:text-ink'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{t('Azure PAT')}</span>
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-8 space-y-6">
            {error && (
              <div className="p-3.5 rounded-sm bg-error-soft/70 border border-error/40 text-error-deep text-body-sm flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* TAB 1: ACCESS CODE LOGIN */}
            {enableAccessCode && loginMode === 'code' && (
              <form onSubmit={handleSubmitCode} className="space-y-4">
                <div className="p-3 rounded-sm bg-link-bg-soft/50 border border-link/30 text-link-deep text-caption flex items-start gap-2.5">
                  <Shield className="w-4 h-4 shrink-0 mt-0.5 text-link" />
                  <div>
                    <strong className="font-semibold block text-ink">
                      {t('Workspace Access Code (Server Environment Protected)')}
                    </strong>
                    <span>
                      {t('Enter your team Access Code to connect directly to Azure Boards and the Sprint Dashboard without providing a PAT or uploading files.')}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-caption-mono uppercase text-body mb-1.5">
                    {t('ACCESS CODE')}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-mute absolute left-3.5 top-3" />
                    <input
                      type={showAccessCode ? 'text' : 'password'}
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value)}
                      placeholder={t('Enter Access Code, e.g. MEOW-SEC-...')}
                      required
                      autoFocus
                      className="w-full h-10 pl-10 pr-10 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAccessCode((v) => !v)}
                      className="absolute right-3 top-2.5 text-mute hover:text-ink"
                      title={showAccessCode ? t('Hide code') : t('Show code')}
                    >
                      {showAccessCode ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 cursor-pointer text-caption text-body">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded-xs border-hairline text-primary focus:ring-0"
                    />
                    <span>{t('Remember sign-in on this device')}</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-10 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  {submitting ? (
                    <span>{t('Verifying access code...')}</span>
                  ) : (
                    <>
                      <span>{t('Sign in with Access Code')}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* TAB 2: PRIMARY ENTRY: UPLOAD CSV */}
            {loginMode === 'csv' && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-caption-mono uppercase text-ink font-medium flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 text-link" />
                    <span>{t('Upload CSV File (Azure Boards Query / Backlog)')}</span>
                  </span>
                  <span className="text-caption-mono text-mute">.CSV UTF-8</span>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragActive(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragActive(false);
                  }}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-md p-6 sm:p-8 text-center cursor-pointer transition-all ${
                    dragActive
                      ? 'border-link bg-link-bg-soft/30'
                      : 'border-hairline-strong/60 hover:border-ink bg-canvas-soft hover:bg-canvas-soft-2/60'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleCsvFile(file);
                    }}
                    className="hidden"
                  />
                  <div className="w-12 h-12 rounded-full bg-primary text-on-primary flex items-center justify-center mx-auto mb-3 shadow-level-2">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="text-body-md-strong text-ink">
                    {t('Click to select a CSV file or drag and drop here')}
                  </div>
                  <p className="text-caption text-body mt-1">
                    {t('Supports Azure Boards Query / Backlog CSV exports or files exported from MeowSprint')}
                  </p>
                  <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-pill bg-primary text-on-primary text-body-sm-strong">
                    <span>{t('Choose .CSV File')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: CONNECT VIA TOKEN (READ-ONLY) */}
            {loginMode === 'pat' && (
                <form
                  onSubmit={handleSubmitToken}
                  className="p-4 sm:p-5 border-t border-hairline bg-canvas space-y-4"
                >
                  {/* Read-Only Security Notice Banner */}
                  <div className="p-3 rounded-sm bg-warning-soft/70 border border-warning/40 text-warning-deep text-caption flex items-start gap-2.5">
                    <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <strong className="font-semibold block text-ink">
                        {t('Security recommendation: Use a Read-Only token only')}
                      </strong>
                      <span>
                        {t('When creating a Personal Access Token (PAT) in Azure DevOps, select only Read scopes:')}{' '}
                        <code className="font-mono bg-canvas px-1 py-0.5 rounded-xs border border-hairline text-ink">
                          Work Items (Read)
                        </code>
                        ,{' '}
                        <code className="font-mono bg-canvas px-1 py-0.5 rounded-xs border border-hairline text-ink">
                          Code (Read)
                        </code>{' '}
                        {t('and')}{' '}
                        <code className="font-mono bg-canvas px-1 py-0.5 rounded-xs border border-hairline text-ink">
                          Build (Read)
                        </code>{' '}
                        {t('only. Do not grant Write/Manage permissions.')}
                      </span>
                    </div>
                  </div>

                  {/* 1. Organization */}
                  <div>
                    <label className="block text-caption-mono uppercase text-body mb-1.5">
                      {t('1. ORGANIZATION NAME (or paste Azure DevOps URL)')}
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-mute absolute left-3.5 top-3" />
                      <input
                        type="text"
                        value={org}
                        onChange={(e) => handleOrgChange(e.target.value)}
                        placeholder={t('Enter Organization name or paste URL...')}
                        autoComplete="organization"
                        required
                        className="w-full h-10 pl-10 pr-3 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm font-mono"
                      />
                    </div>
                  </div>

                  {/* 2. Project */}
                  <div>
                    <label className="block text-caption-mono uppercase text-body mb-1.5">
                      {t('2. PROJECT NAME')}
                    </label>
                    <div className="relative">
                      <FolderKanban className="w-4 h-4 text-mute absolute left-3.5 top-3" />
                      <input
                        type="text"
                        value={project}
                        onChange={(e) => setProject(e.target.value)}
                        placeholder={t('Enter Project name...')}
                        required
                        className="w-full h-10 pl-10 pr-3 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm font-mono"
                      />
                    </div>
                  </div>

                  {/* 3. Personal Access Token (PAT) */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
                      <label className="block text-caption-mono uppercase text-body">
                        {t('3. PERSONAL ACCESS TOKEN (READ-ONLY SCOPE)')}
                      </label>
                      <a
                        href="https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate?view=azure-devops&tabs=Windows"
                        target="_blank"
                        rel="noreferrer"
                        className="text-caption-mono text-link hover:underline"
                      >
                        {t('How to create a Read-Only Token ↗')}
                      </a>
                    </div>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-mute absolute left-3.5 top-3" />
                      <input
                        type={showPat ? 'text' : 'password'}
                        value={pat}
                        onChange={(e) => setPat(e.target.value)}
                        placeholder={t('Enter Personal Access Token (Read-only)...')}
                        required
                        className="w-full h-10 pl-10 pr-10 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPat((v) => !v)}
                        className="absolute right-3 top-2.5 text-mute hover:text-ink"
                        title={showPat ? t('Hide Token') : t('Show Token')}
                      >
                        {showPat ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Remember Me Checkbox + Clear Saved Button */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-start sm:items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 mt-0.5 sm:mt-0 rounded-xs border-hairline text-ink focus:ring-0 accent-black shrink-0"
                      />
                      <span className="text-body-sm text-ink">
                        {t('Remember on this device')}
                      </span>
                    </label>

                    {hasRemembered && (
                      <button
                        type="button"
                        onClick={handleClearSaved}
                        className="text-caption-mono text-error-deep hover:underline inline-flex items-center gap-1 shrink-0 self-end sm:self-auto"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{t('Clear saved credentials')}</span>
                      </button>
                    )}
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-10 px-5 rounded-sm bg-primary hover:bg-ink/90 text-on-primary text-body-sm-strong inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>{t('Connecting to Azure DevOps...')}</span>
                      </>
                    ) : (
                      <>
                        <span>{t('Sign in with Read-Only Token')}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </main>

      <footer className="py-4 px-4 text-center text-caption-mono text-mute border-t border-hairline bg-canvas flex flex-wrap items-center justify-center gap-2.5">
        <span>{t('CSV files and tokens are processed securely in your browser.')}</span>
        <span className="px-2 py-0.5 rounded-full bg-link-bg-soft/70 text-link-deep text-caption-mono font-semibold border border-link/30">
          Beta 1.3
        </span>
      </footer>
    </div>
  );
}
