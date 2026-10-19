import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import logoImg from '../img/Logo.png';
import {
  loadRememberedCreds,
  saveActiveSession,
  clearRememberedCreds,
  apiFetch,
} from '../utils/auth.js';

export default function LoginView({ onLoginSuccess }) {
  const remembered = loadRememberedCreds();

  const [org, setOrg] = useState(remembered?.org || '');
  const [project, setProject] = useState(remembered?.project || '');
  const [pat, setPat] = useState(remembered?.pat || '');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPat, setShowPat] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [hasRemembered, setHasRemembered] = useState(
    Boolean(remembered?.org || remembered?.project || remembered?.pat)
  );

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

  const handleSubmit = async (e) => {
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
    clearRememberedCreds();
    setOrg('');
    setProject('');
    setPat('');
    setHasRemembered(false);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-canvas-soft text-ink flex flex-col justify-between">
      {/* Top Minimal Brand Bar */}
      <header className="border-b border-hairline bg-canvas">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2">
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
                  LOGIN
                </span>
              </div>
              <p className="text-caption-mono text-mute truncate">
                Connect your Organization, Project & Personal Access Token
              </p>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-caption-mono text-mute shrink-0">
            <ShieldCheck className="w-4 h-4 text-link" />
            <span>Direct Azure DevOps REST API v7.1</span>
          </div>
        </div>
      </header>

      {/* Main Centered Login Card */}
      <main className="flex-1 flex items-center justify-center px-3.5 sm:px-4 py-6 sm:py-12">
        <div className="w-full max-w-lg bg-canvas rounded-md shadow-level-3 border border-hairline overflow-hidden">
          <div className="p-5 sm:p-8 border-b border-hairline bg-canvas">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-caption-mono uppercase text-mute">
                MEOWSPRINT · AZURE DEVOPS AUTHENTICATION
              </div>
              {hasRemembered && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep text-caption-mono">
                  <CheckCircle2 className="w-3 h-3" />
                  จำค่าล่าสุดไว้แล้ว
                </span>
              )}
            </div>

            <h1 className="text-display-md text-ink mt-1.5">
              เข้าสู่ระบบ MeowSprint.
            </h1>
            <p className="text-body-sm text-body mt-1">
              กรอกชื่อ Organization, Project และ Personal Access Token (PAT) เพื่อดึงข้อมูล Sprint, ตารางเวลาทีม และ Pull Requests
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-5 sm:p-8 space-y-4 sm:space-y-5">
            {error && (
              <div className="p-3.5 rounded-sm bg-error-soft/70 border border-error/40 text-error-deep text-body-sm flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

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
              <p className="text-[11px] font-mono text-mute mt-1 break-all">
                https://dev.azure.com/
                <span className="text-ink font-medium">
                  {org.trim() || '{organization}'}
                </span>
                /
                <span className="text-ink font-medium">
                  {project.trim() || '{project}'}
                </span>
              </p>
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
                  3. PERSONAL ACCESS TOKEN (TOKEN / PAT)
                </label>
                <a
                  href="https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate?view=azure-devops&tabs=Windows"
                  target="_blank"
                  rel="noreferrer"
                  className="text-caption-mono text-link hover:underline"
                >
                  วิธีการเอา Token ↗
                </a>
              </div>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-mute absolute left-3.5 top-3" />
                <input
                  type={showPat ? 'text' : 'password'}
                  value={pat}
                  onChange={(e) => setPat(e.target.value)}
                  placeholder="กรอก Personal Access Token..."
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
                  จำค่า Organization, Project และ Token ไว้ในเครื่องนี้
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
              className="w-full h-11 px-5 rounded-sm bg-primary hover:bg-primary-hover text-on-primary text-body-sm-strong inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>กำลังตรวจสอบและเชื่อมต่อ Azure DevOps...</span>
                </>
              ) : (
                <>
                  <span>เข้าสู่ระบบ (Connect & Remember)</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </main>

      <footer className="py-4 px-4 text-center text-caption-mono text-mute border-t border-hairline bg-canvas">
        ข้อมูลการเข้าสู่ระบบจะถูกจดจำไว้ใน LocalStorage ของเบราว์เซอร์เครื่องนี้
      </footer>
    </div>
  );
}
