import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, resolveApiUrl } from '../../api';
import type { SystemSettings } from '../../types';

const DEFAULT_BANNER_IMAGE = '/src/assets/images/miniapp_neon_banner_1796661599623.jpg';
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface MiniAppConfigModuleProps {
  onOpenMiniAppPreview: () => void;
}

export const MiniAppConfigModule: React.FC<MiniAppConfigModuleProps> = ({
  onOpenMiniAppPreview,
}) => {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [miniappUrl, setMiniappUrl] = useState('');
  const [miniappTitle, setMiniappTitle] = useState('');
  const [miniappSubtitle, setMiniappSubtitle] = useState('');
  const [miniappBannerUrl, setMiniappBannerUrl] = useState('');
  const [referralEnabled, setReferralEnabled] = useState(true);
  const [requireInitData, setRequireInitData] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [previewImgError, setPreviewImgError] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'direct' | 'backend' | 'active' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const directBackendUrl = `${window.location.origin}/miniapp`;
  const backendOrigin = window.location.origin;

  useEffect(() => {
    void (async () => {
      try {
        const s = await apiFetch<SystemSettings>('/api/settings');
        setSettings(s);
        setMiniappUrl(s.miniapp_url || `${window.location.origin}/miniapp`);
        setMiniappTitle(s.miniapp_title || '');
        setMiniappSubtitle(s.miniapp_subtitle || '');
        setMiniappBannerUrl(s.miniapp_banner_url || '');
        setReferralEnabled(s.referral_enabled === 1);
        setRequireInitData(s.require_init_data_in_prod === 1);
      } catch (err) {
        setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Load failed' });
      }
    })();
  }, []);

  const cleanBanner = miniappBannerUrl.trim();
  const isBannerRemoved = cleanBanner === 'none';
  const rawPreviewSrc = !cleanBanner ? DEFAULT_BANNER_IMAGE : cleanBanner;
  const resolvedPreviewSrc =
    rawPreviewSrc.startsWith('/api/') || rawPreviewSrc.startsWith('/uploads/')
      ? resolveApiUrl(rawPreviewSrc)
      : rawPreviewSrc;

  useEffect(() => {
    setPreviewImgError(false);
  }, [resolvedPreviewSrc]);

  const handleCopy = async (key: 'direct' | 'backend' | 'active', value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const persistBannerSetting = async (nextBannerValue: string, successText: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<SystemSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          miniapp_banner_url: nextBannerValue,
        }),
      });
      setSettings(updated);
      setMiniappBannerUrl(updated.miniapp_banner_url || '');
      setFeedback({ type: 'ok', text: successText });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Update failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
      setFeedback({
        type: 'err',
        text: 'Unsupported file type. Please choose a JPG, JPEG, PNG or WebP image.',
      });
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setFeedback({
        type: 'err',
        text: 'Image file is too large. Maximum allowed size is 5 MB.',
      });
      return;
    }

    setUploadingImage(true);
    setFeedback(null);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error('Failed to read image file.'));
          }
        };
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch<{ ok: boolean; banner_url: string; settings: SystemSettings }>(
        '/api/miniapp/banner/upload',
        {
          method: 'POST',
          body: JSON.stringify({
            filename: file.name,
            data_url: dataUrl,
          }),
        }
      );

      setSettings(res.settings);
      setMiniappBannerUrl(res.banner_url);
      setFeedback({
        type: 'ok',
        text: 'Mini App banner image uploaded to persistent storage and activated.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Banner upload failed',
      });
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<SystemSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          miniapp_url: miniappUrl.trim(),
          miniapp_title: miniappTitle.trim(),
          miniapp_subtitle: miniappSubtitle.trim(),
          miniapp_banner_url: miniappBannerUrl.trim(),
          referral_enabled: referralEnabled ? 1 : 0,
          require_init_data_in_prod: requireInitData ? 1 : 0,
        }),
      });
      setSettings(updated);
      setMiniappBannerUrl(updated.miniapp_banner_url || '');
      setFeedback({ type: 'ok', text: 'Mini App settings saved.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const isVercelActive = miniappUrl.includes('.vercel.app');
  const storageInfo = settings?.storage_info;
  const storageLabel =
    storageInfo?.source === 'render_disk'
      ? 'Render Persistent Disk (/var/data)'
      : storageInfo?.source === 'env'
      ? `Custom DATA_DIR (${storageInfo.data_dir})`
      : `Local Data Dir (${storageInfo?.data_dir || './data'})`;

  const bannerModeLabel = isBannerRemoved
    ? 'Removed (Compact Gradient)'
    : !cleanBanner
    ? 'Default Neon Banner'
    : cleanBanner.startsWith('/api/uploads/')
    ? 'Persistent Uploaded Image'
    : 'Custom Image URL';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Telegram Mini App Management</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure Direct Backend or Vercel Mini App HTTPS URL, persistent banner artwork, and Telegram initData security.
          </p>
        </div>
        <button
          onClick={onOpenMiniAppPreview}
          className="electric-cta px-4 py-2.5 rounded-lg text-xs font-medium text-white flex items-center gap-2 cursor-pointer"
        >
          <Smartphone className="w-4 h-4" />
          <span>Open Live Mini App Preview</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Persistent Storage Status */}
      {storageInfo && (
        <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 max-w-3xl">
          <div className="flex items-center gap-2.5 text-xs text-slate-200">
            <Database
              className={`w-4 h-4 shrink-0 ${
                storageInfo.source === 'local' ? 'text-amber-400' : 'text-emerald-400'
              }`}
            />
            <div>
              <span className="font-medium text-white">Storage: </span>
              <span className="font-mono-tabular text-slate-300">{storageLabel}</span>
            </div>
          </div>
          {storageInfo.source === 'local' ? (
            <span className="text-[11px] text-amber-300">
              Render deploy-এ স্থায়ী সংরক্ষণের জন্য Persistent Disk (`/var/data`) ও `DATA_DIR` সেট করুন
            </span>
          ) : (
            <span className="text-[11px] text-emerald-300">
              Persistent across redeploys
            </span>
          )}
        </div>
      )}

      {/* Mini App Banner / Image Manager */}
      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-5 sm:p-6 space-y-5 max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-medium text-white">
            <ImageIcon className="w-4 h-4 text-sky-400" />
            <span>Mini App Banner &amp; Image Manager</span>
          </div>
          <span className="text-xs text-sky-300">{bannerModeLabel}</span>
        </div>

        {/* Live Mobile Banner Preview */}
        <div className="rounded-2xl overflow-hidden border border-slate-800 bg-[#070B16]">
          {isBannerRemoved ? (
            <div
              className="px-5 py-6 border-b border-slate-800/60"
              style={{
                background:
                  'radial-gradient(circle at 20% 20%, rgba(14, 165, 233, 0.2), transparent 65%), linear-gradient(135deg, #070d1d 0%, #0b1120 100%)',
              }}
            >
              <div className="text-[11px] text-sky-300/80 mb-1">Banner Hidden (Compact Mode)</div>
              <div className="text-base sm:text-lg font-bold text-white font-bengali">
                {miniappTitle || 'প্রিমিয়াম অ্যাক্সেস পোর্টাল'}
              </div>
            </div>
          ) : (
            <div className="relative h-40 sm:h-48 bg-[#070D1D]">
              {!previewImgError ? (
                <img
                  src={resolvedPreviewSrc}
                  alt="Mini App Banner Preview"
                  referrerPolicy="no-referrer"
                  onError={() => setPreviewImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className="w-full h-full flex flex-col items-center justify-center gap-2 px-4 text-center"
                  style={{
                    background:
                      'radial-gradient(circle at 30% 30%, rgba(14, 165, 233, 0.28), transparent 60%), linear-gradient(135deg, #050811 0%, #0b1630 100%)',
                  }}
                >
                  <ShieldCheck className="w-10 h-10 text-sky-400/60" />
                  <span className="text-xs text-rose-300">
                    Preview could not load this image URL. Verify the URL or upload an image file.
                  </span>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B1120] via-[#0B1120]/45 to-transparent" />
              <div className="absolute bottom-3.5 left-4 right-4">
                <div className="text-[11px] text-sky-300/90 mb-0.5">Live Mini App Hero Preview</div>
                <div className="text-base sm:text-lg font-bold text-white font-bengali">
                  {miniappTitle || 'প্রিমিয়াম অ্যাক্সেস পোর্টাল'}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Upload + Quick Actions */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={uploadingImage || saving}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-4 py-2 rounded-lg electric-cta text-xs font-medium text-white flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Upload className="w-4 h-4" />
            <span>{uploadingImage ? 'Uploading...' : 'Upload / Replace Image'}</span>
          </button>

          <button
            type="button"
            disabled={uploadingImage || saving || !cleanBanner}
            onClick={() =>
              void persistBannerSetting('', 'Restored default Mini App neon banner.')
            }
            className="min-h-[42px] px-3.5 py-2 rounded-lg bg-slate-800/90 border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore Default</span>
          </button>

          <button
            type="button"
            disabled={uploadingImage || saving || isBannerRemoved}
            onClick={() =>
              void persistBannerSetting('none', 'Removed banner image (compact gradient header active).')
            }
            className="min-h-[42px] px-3.5 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 hover:bg-rose-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Remove Image</span>
          </button>
        </div>

        {/* Image URL Input + Apply */}
        <div className="space-y-1.5">
          <label className="block text-xs text-slate-400">
            Or Set Banner via Image URL (JPG, PNG, WebP — max 5 MB for uploads)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={isBannerRemoved ? '' : miniappBannerUrl}
              onChange={(e) => setMiniappBannerUrl(e.target.value)}
              placeholder="https://example.com/banner.webp (leave blank for default)"
              className="flex-1 px-3 py-2.5 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
            />
            <button
              type="button"
              disabled={saving || uploadingImage}
              onClick={() =>
                void persistBannerSetting(
                  isBannerRemoved ? '' : miniappBannerUrl.trim(),
                  'Mini App banner image URL saved.'
                )
              }
              className="min-h-[42px] px-4 py-2 rounded-lg bg-sky-500/15 border border-sky-400/35 text-xs font-medium text-sky-200 hover:bg-sky-500/25 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              Apply Image URL
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Uploaded images are stored inside persistent storage (<span className="font-mono-tabular">{storageInfo?.uploads_dir || 'DATA_DIR/uploads'}</span>) and remain intact across GitHub updates &amp; Render redeploys.
          </p>
        </div>
      </div>

      {/* Dual Deployment Mode Card: Direct Backend URL + Vercel URL */}
      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-5 space-y-4 max-w-3xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-medium text-white">
            <Globe className="w-4 h-4 text-sky-400" />
            <span>Dual URL Setup (Direct Backend &amp; Vercel)</span>
          </div>
          <span className="text-xs text-sky-300">
            Active: {isVercelActive ? 'Vercel Frontend' : 'Direct Backend'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg bg-[#070B16] border border-slate-800 p-3.5 space-y-2">
            <div className="text-xs font-medium text-slate-200">1. Direct Backend Mini App URL</div>
            <div className="text-[11px] text-slate-400 font-mono-tabular break-all">{directBackendUrl}</div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(settings?.miniapp_url_env_configured)}
                onClick={() => setMiniappUrl(directBackendUrl)}
                className="px-2.5 py-1.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-[11px] text-sky-200 hover:bg-sky-500/25 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Use This URL
              </button>
              <button
                type="button"
                onClick={() => void handleCopy('direct', directBackendUrl)}
                className="px-2.5 py-1.5 rounded-md bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === 'direct' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'direct' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-lg bg-[#070B16] border border-slate-800 p-3.5 space-y-2">
            <div className="text-xs font-medium text-slate-200">2. Vercel Env (`VITE_API_BASE_URL`)</div>
            <div className="text-[11px] text-slate-400 font-mono-tabular break-all">{backendOrigin}</div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleCopy('backend', backendOrigin)}
                className="px-2.5 py-1.5 rounded-md bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === 'backend' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'backend' ? 'Copied' : 'Copy API Base URL'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-5 max-w-3xl"
      >
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className="block text-xs text-slate-400">
              Active Mini App Public HTTPS URL (Register in BotFather &amp; Bot Buttons)
            </label>
            <div className="flex items-center gap-3">
              {settings?.miniapp_url_env_configured && (
                <span className="text-[11px] font-medium text-amber-300">Managed via MINIAPP_URL Env</span>
              )}
              <button
                type="button"
                onClick={() => void handleCopy('active', miniappUrl)}
                className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === 'active' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'active' ? 'Copied' : 'Copy Active URL'}</span>
              </button>
            </div>
          </div>
          <input
            type="url"
            value={miniappUrl}
            onChange={(e) => setMiniappUrl(e.target.value)}
            disabled={Boolean(settings?.miniapp_url_env_configured)}
            placeholder="https://your-app.vercel.app/miniapp"
            className="w-full px-3 py-2.5 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400 disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <p className="text-[11px] text-slate-500 mt-1.5">
            {settings?.miniapp_url_env_configured
              ? 'MINIAPP_URL is locked via Render Environment Variables. Dynamic title, subtitle, banner image, and security toggles below remain editable.'
              : 'Paste your Vercel URL (https://your-app.vercel.app/miniapp) or switch back to the Direct Backend URL anytime, then click Save.'}
          </p>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1.5">
            Visitor Headline (Bengali)
          </label>
          <input
            type="text"
            value={miniappTitle}
            onChange={(e) => setMiniappTitle(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-bengali focus:outline-none focus:border-sky-400"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1.5">
            Visitor Subtitle Instructions (Bengali)
          </label>
          <textarea
            rows={2}
            value={miniappSubtitle}
            onChange={(e) => setMiniappSubtitle(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-bengali focus:outline-none focus:border-sky-400"
          />
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-800/80">
          <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={referralEnabled}
              onChange={(e) => setReferralEnabled(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-sky-500"
            />
            <span>Enable Optional Referral Link Sharing inside Mini App (never mandatory)</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={requireInitData}
              onChange={(e) => setRequireInitData(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-sky-500"
            />
            <span>Enforce Strict Telegram WebApp initData HMAC-SHA256 Validation</span>
          </label>
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-slate-500">
            {settings?.bot_username ? `Bot: @${settings.bot_username}` : 'Bot username not synced yet'}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="electric-cta px-5 py-2.5 rounded-lg text-xs font-medium text-white flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Mini App Config'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
