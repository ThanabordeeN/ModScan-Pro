'use client';

import React, { useState, useEffect, useRef } from 'react';
import { updateAPI, type UpdateInfo, type UpdateProgress } from '@/lib/electron-api';
import { useLanguage } from '@/context/LanguageContext';
import { Download, RefreshCw, X, AlertCircle, CheckCircle2, Loader2, ExternalLink } from 'lucide-react';

export default function UpdateNotification() {
  const { t, language } = useLanguage();
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const manualTriggerRef = useRef(false);

  useEffect(() => {
    const onManualTrigger = () => {
      manualTriggerRef.current = true;
      setUpdateInfo({ status: 'checking' });
      setIsVisible(true);
    };
    window.addEventListener('modscan:update-manual-check', onManualTrigger);

    updateAPI.onStatus((info) => {
      setUpdateInfo(info);
      if (
        info.status === 'available' ||
        info.status === 'downloading' ||
        info.status === 'ready' ||
        info.status === 'error'
      ) {
        manualTriggerRef.current = false;
        setIsVisible(true);
      } else if (info.status === 'not-available') {
        if (manualTriggerRef.current) {
          manualTriggerRef.current = false;
          setIsVisible(true);
          setTimeout(() => setIsVisible(false), 4000);
        }
      }
    });

    updateAPI.onProgress((p) => {
      setProgress(p);
      setUpdateInfo((prev) =>
        prev && prev.status === 'downloading'
          ? prev
          : { ...(prev || {}), status: 'downloading' },
      );
      setIsVisible(true);
    });

    return () => {
      window.removeEventListener('modscan:update-manual-check', onManualTrigger);
      updateAPI.removeListeners();
    };
  }, []);

  const handleDownload = async () => {
    setUpdateInfo((prev) => ({ ...(prev || {}), status: 'downloading' }));
    await updateAPI.download();
  };

  const handleInstall = async () => {
    await updateAPI.install();
  };

  const closeNotification = () => {
    manualTriggerRef.current = false;
    setIsVisible(false);
  };

  if (!isVisible || !updateInfo) return null;

  const isSignatureError =
    updateInfo.status === 'error' &&
    /signature|code sign|Gatekeeper|zip/i.test(updateInfo.error || '');

  const speedMb =
    progress && progress.bytesPerSecond > 0
      ? `${(progress.bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`
      : '';

  const releaseUrl = updateInfo.version
    ? `https://github.com/ThanabordeeN/ModScan-Pro/releases/tag/v${updateInfo.version}`
    : 'https://github.com/ThanabordeeN/ModScan-Pro/releases/latest';

  return (
    <div className="fixed bottom-6 right-6 z-[9999] w-96 animate-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 instrument-panel-strong shadow-2xl overflow-hidden">
        <div className="p-5">
          <div className="flex items-start justify-between mb-3">
            <div className="flex items-center gap-3 instrument-accent dark:instrument-accent">
              {updateInfo.status === 'checking' && <Loader2 className="w-5 h-5 animate-spin" />}
              {updateInfo.status === 'available' && <Download className="w-5 h-5" />}
              {updateInfo.status === 'downloading' && <Loader2 className="w-5 h-5 animate-spin" />}
              {updateInfo.status === 'ready' && <CheckCircle2 className="w-5 h-5" />}
              {updateInfo.status === 'not-available' && <CheckCircle2 className="w-5 h-5 text-emerald-500" />}
              {updateInfo.status === 'error' && <AlertCircle className="w-5 h-5 text-rose-500" />}
              <h4 className="font-bold text-slate-900 dark:text-white tracking-tight">
                {updateInfo.status === 'error' ? t('common_error') : 'Software Update'}
              </h4>
            </div>
            <button
              onClick={closeNotification}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {updateInfo.status === 'checking' &&
                (language === 'th' ? 'กำลังตรวจสอบอัปเดตล่าสุด...' : 'Checking GitHub Releases for updates...')}
              {updateInfo.status === 'not-available' &&
                (language === 'th' ? 'คุณใช้งานเวอร์ชันล่าสุดอยู่แล้ว' : 'You are already running the latest version.')}
              {updateInfo.status === 'available' && t('update_available').replace('{version}', updateInfo.version || '')}
              {updateInfo.status === 'downloading' &&
                `${t('update_downloading').replace('{progress}', progress?.percent.toString() || '0')}${speedMb ? ` (${speedMb})` : ''}`}
              {updateInfo.status === 'ready' && t('update_ready')}
              {updateInfo.status === 'error' &&
                (isSignatureError
                  ? language === 'th'
                    ? 'macOS บล็อกการอัปเดตอัตโนมัติ (ยังไม่ได้ Sign Certificate) กรุณาดาวน์โหลดไฟล์ .dmg จาก GitHub เพื่อติดตั้งทับ'
                    : 'Auto-install blocked by unsigned macOS signature check. Download the latest installer from GitHub.'
                  : t('update_error').replace('{error}', updateInfo.error || 'Unknown'))}
            </p>

            {updateInfo.status === 'downloading' && (
              <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-instrument-full overflow-hidden">
                <div
                  className="h-full bg-instrument-accent transition-all duration-300"
                  style={{ width: `${Math.max(4, progress?.percent || 0)}%` }}
                />
              </div>
            )}

            <div className="flex gap-2 mt-4">
              {updateInfo.status === 'available' && (
                <>
                  <button
                    onClick={handleDownload}
                    className="flex-1 instrument-button-primary"
                  >
                    {t('update_btn_download')}
                  </button>
                  <a
                    href={releaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="instrument-button flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    GitHub
                  </a>
                </>
              )}
              {updateInfo.status === 'ready' && (
                <button
                  onClick={handleInstall}
                  className="flex-1 instrument-button-primary flex items-center justify-center gap-2"
                >
                  <RefreshCw className="w-4 h-4" />
                  {t('update_btn_install')}
                </button>
              )}
              {updateInfo.status === 'error' && (
                <>
                  <button
                    onClick={() => updateAPI.check()}
                    className="flex-1 instrument-button"
                  >
                    Retry
                  </button>
                  <a
                    href={releaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 instrument-button-primary flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    GitHub Release
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
