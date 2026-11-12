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

export default function LoginView({ onLoginSuccess }) {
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
          'ไม่สามารถอ่านไฟล์ CSV ได้ กรุณาตรวจสอบรูปแบบคอลัมน์ในไฟล์ CSV'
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
      setError('กรุณากรอก Access Code');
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
        throw new Error(data.error || 'Access Code ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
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
      setError(err.message || 'เกิดข้อผิดพลาดในการตรวจสอบ Access Code');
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
      setError('กรุณากรอก Organization, Project และ Token (PAT) ให้ครบถ้วน');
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
          'ไม่สามารถเชื่อมต่อ Azure DevOps ได้ กรุณาตรวจสอบ Organization, Project และ Token อีกครั้ง'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleClearSaved = () => {
    try {
      localStorage.clear();
      sessionStorage.clear();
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
                Upload Azure Boards CSV or connect with Read-Only PAT
              </p>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-caption-mono text-mute shrink-0">
            <ShieldCheck className="w-4 h-4 text-link" />
            <span>CSV Import & Read-Only Azure DevOps API</span>
          </div>
        </div>
      </header>

      {/* Main Centered Entry Card */}
      <main className="flex-1 flex items-center justify-center px-3.5 sm:px-4 py-6 sm:py-12 relative overflow-hidden">
        <div className="absolute inset-0 vercel-hero-mesh pointer-events-none opacity-75" />

        <div className="relative w-full max-w-xl bg-canvas rounded-lg shadow-level-4 border border-hairline overflow-hidden">
          <div className="p-5 sm:p-8 border-b border-hairline bg-canvas">
            <div className="text-caption-mono uppercase text-mute">
              MEOWSPRINT · WORKSPACE ENTRY
            </div>
            <h1 className="text-display-md text-ink mt-1.5">
              เริ่มต้นใช้งาน MeowSprint.
            </h1>
            <p className="text-body-sm text-body mt-1">
              {enableAccessCode
                ? 'เข้าใช้งานด้วย Access Code ประจำทีม หรืออัปโหลดไฟล์ CSV จาก Azure Boards เพื่อดูสรุป Sprint ได้ทันที'
                : 'อัปโหลดไฟล์ CSV จาก Azure Boards หรือเชื่อมต่อด้วย Azure DevOps PAT เพื่อดูสรุป Sprint ได้ทันที'}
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
                  <span>Access Code</span>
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
                <span>อัปโหลด CSV</span>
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
                <span>Azure PAT</span>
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
                      รหัสผ่านเข้าใช้งาน (Server Environment Protected)
                    </strong>
                    <span>
                      ใส่รหัส Access Code ที่ได้รับจากทีม เพื่อเข้าถึง Azure Boards และ Sprint Dashboard ได้ทันทีโดยไม่ต้องใส่ PAT หรืออัปโหลดไฟล์
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-caption-mono uppercase text-body mb-1.5">
                    ACCESS CODE (รหัสผ่านเข้าใช้งาน)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-mute absolute left-3.5 top-3" />
                    <input
                      type={showAccessCode ? 'text' : 'password'}
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value)}
                      placeholder="กรอกรหัส Access Code เช่น MEOW-SEC-..."
                      required
                      autoFocus
                      className="w-full h-10 pl-10 pr-10 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAccessCode((v) => !v)}
                      className="absolute right-3 top-2.5 text-mute hover:text-ink"
                      title={showAccessCode ? 'ซ่อนรหัส' : 'แสดงรหัส'}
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
                    <span>จดจำการเข้าสู่ระบบในอุปกรณ์นี้</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-10 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  {submitting ? (
                    <span>กำลังตรวจสอบรหัส...</span>
                  ) : (
                    <>
                      <span>เข้าสู่ระบบด้วย Access Code</span>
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
                    <span>อัปโหลดไฟล์ CSV (Azure Boards Query / Backlog)</span>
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
                    คลิกเพื่อเลือกไฟล์ CSV หรือลากไฟล์มาวางที่นี่
                  </div>
                  <p className="text-caption text-body mt-1">
                    รองรับไฟล์ CSV จาก Azure Boards Query / Backlog หรือไฟล์ที่ Export จาก MeowSprint
                  </p>
                  <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-pill bg-primary text-on-primary text-body-sm-strong">
                    <span>เลือกไฟล์ .CSV จากเครื่อง</span>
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
                        คำแนะนำเพื่อความปลอดภัย: กรุณาใช้ Token สิทธิ์เฉพาะ Read-Only เท่านั้น
                      </strong>
                      <span>
                        เมื่อสร้าง Personal Access Token (PAT) ใน Azure DevOps ให้ติ๊กเลือกเฉพาะสิทธิ์การอ่าน (Read) ได้แก่{' '}
                        <code className="font-mono bg-canvas px-1 py-0.5 rounded-xs border border-hairline text-ink">
                          Work Items (Read)
                        </code>
                        ,{' '}
                        <code className="font-mono bg-canvas px-1 py-0.5 rounded-xs border border-hairline text-ink">
                          Code (Read)
                        </code>{' '}
                        และ{' '}
                        <code className="font-mono bg-canvas px-1 py-0.5 rounded-xs border border-hairline text-ink">
                          Build (Read)
                        </code>{' '}
                        เท่านั้น ห้ามเปิดสิทธิ์ Write/Manage
                      </span>
                    </div>
                  </div>

                  {/* 1. Organization */}
                  <div>
                    <label className="block text-caption-mono uppercase text-body mb-1.5">
                      1. ORGANIZATION NAME (หรือวาง URL ของ Azure DevOps)
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-mute absolute left-3.5 top-3" />
                      <input
                        type="text"
                        value={org}
                        onChange={(e) => handleOrgChange(e.target.value)}
                        placeholder="กรอกชื่อ Organization หรือวาง URL..."
                        autoComplete="organization"
                        required
                        className="w-full h-10 pl-10 pr-3 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm font-mono"
                      />
                    </div>
                  </div>

                  {/* 2. Project */}
                  <div>
                    <label className="block text-caption-mono uppercase text-body mb-1.5">
                      2. PROJECT NAME
                    </label>
                    <div className="relative">
                      <FolderKanban className="w-4 h-4 text-mute absolute left-3.5 top-3" />
                      <input
                        type="text"
                        value={project}
                        onChange={(e) => setProject(e.target.value)}
                        placeholder="กรอกชื่อ Project..."
                        required
                        className="w-full h-10 pl-10 pr-3 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm font-mono"
                      />
                    </div>
                  </div>

                  {/* 3. Personal Access Token (PAT) */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
                      <label className="block text-caption-mono uppercase text-body">
                        3. PERSONAL ACCESS TOKEN (เฉพาะสิทธิ์ READ เท่านั้น)
                      </label>
                      <a
                        href="https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate?view=azure-devops&tabs=Windows"
                        target="_blank"
                        rel="noreferrer"
                        className="text-caption-mono text-link hover:underline"
                      >
                        วิธีสร้าง Token (Read-Only) ↗
                      </a>
                    </div>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-mute absolute left-3.5 top-3" />
                      <input
                        type={showPat ? 'text' : 'password'}
                        value={pat}
                        onChange={(e) => setPat(e.target.value)}
                        placeholder="กรอก Personal Access Token (Read-only)..."
                        required
                        className="w-full h-10 pl-10 pr-10 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPat((v) => !v)}
                        className="absolute right-3 top-2.5 text-mute hover:text-ink"
                        title={showPat ? 'ซ่อน Token' : 'แสดง Token'}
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
                        จำค่าไว้ในเครื่องนี้
                      </span>
                    </label>

                    {hasRemembered && (
                      <button
                        type="button"
                        onClick={handleClearSaved}
                        className="text-caption-mono text-error-deep hover:underline inline-flex items-center gap-1 shrink-0 self-end sm:self-auto"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>ล้างค่าที่จำไว้</span>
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
                        <span>กำลังเชื่อมต่อ Azure DevOps...</span>
                      </>
                    ) : (
                      <>
                        <span>เข้าสู่ระบบด้วย Read-Only Token</span>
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
        <span>ข้อมูล CSV และ Token จะถูกประมวลผลบนเบราว์เซอร์ของคุณอย่างปลอดภัย</span>
        <span className="px-2 py-0.5 rounded-full bg-link-bg-soft/70 text-link-deep text-caption-mono font-semibold border border-link/30">
          Beta 1.0
        </span>
      </footer>
    </div>
  );
}
