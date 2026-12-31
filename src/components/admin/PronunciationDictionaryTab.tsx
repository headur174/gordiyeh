import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  BookOpen,
  Plus,
  Trash2,
  Save,
  Volume2,
  Eye,
  CheckCircle2,
  AlertCircle,
  Search,
  RefreshCw,
} from 'lucide-react';
import type { PodcastPronunciationEntry } from '../../types/podcastStudio';
import { toPersianDigits } from '../../utils/supportChatStore';

export const PronunciationDictionaryTab: React.FC = () => {
  const [entries, setEntries] = useState<PodcastPronunciationEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Add new entry fields
  const [newTerm, setNewTerm] = useState('');
  const [newSpoken, setNewSpoken] = useState('');
  const [newNotes, setNewNotes] = useState('');

  // Preview sandbox
  const [sampleText, setSampleText] = useState(
    'بررسی تخصصی گجت‌های گُردیه با نمایشگر OLED، پورت USB-C، پشتیبانی از Wi-Fi و حذف نویز ANC با نرخ ۶۰ FPS.'
  );
  const [previewResult, setPreviewResult] = useState<{
    normalizedText: string;
    replacementsApplied: Array<{ term: string; spokenForm: string; count: number }>;
  } | null>(null);
  const [previewingAudio, setPreviewingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const loadDictionary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/podcast/admin/pronunciation', { credentials: 'include' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.entries)) {
        setEntries(data.entries);
      } else {
        setFeedback({ ok: false, text: data?.error || 'خطا در دریافت فرهنگ تلفظ.' });
      }
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با سرور برای دریافت فرهنگ تلفظ برقرار نشد.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDictionary();
  }, [loadDictionary]);

  const handleSaveDictionary = async (targetEntries = entries) => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/podcast/admin/pronunciation', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ entries: targetEntries }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'خطا در ذخیره فرهنگ تلفظ.' });
        return;
      }
      setEntries(data.entries || targetEntries);
      setFeedback({
        ok: true,
        text: 'فرهنگ تلفظ فارسی با موفقیت ذخیره شد و در تمام تبدیل‌های صوتی (TTS) اعمال می‌شود.',
      });
    } catch {
      setFeedback({ ok: false, text: 'خطا در ارتباط با سرور هنگام ذخیره فرهنگ تلفظ.' });
    } finally {
      setSaving(false);
    }
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const term = newTerm.trim();
    const spokenForm = newSpoken.trim();
    if (!term || !spokenForm) {
      setFeedback({ ok: false, text: 'عبارت اصلی و شکل تلفظ فارسی هر دو الزامی هستند.' });
      return;
    }
    const created: PodcastPronunciationEntry = {
      id: `pron_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      term,
      spokenForm,
      notes: newNotes.trim() || undefined,
      enabled: true,
    };
    const nextList = [created, ...entries];
    setEntries(nextList);
    setNewTerm('');
    setNewSpoken('');
    setNewNotes('');
    await handleSaveDictionary(nextList);
  };

  const handleUpdateField = (id: string, patch: Partial<PodcastPronunciationEntry>) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  };

  const handleDeleteEntry = (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
  };

  const handleRunTextPreview = async () => {
    if (!sampleText.trim()) return;
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/podcast/admin/pronunciation/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ text: sampleText, entries }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'خطا در پیش‌نمایش تلفظ.' });
        return;
      }
      setPreviewResult({
        normalizedText: data.normalizedText,
        replacementsApplied: data.replacementsApplied || [],
      });
    } catch {
      setFeedback({ ok: false, text: 'خطا در پیش‌نمایش تلفظ متنی.' });
    }
  };

  const handlePreviewAudio = async () => {
    if (!sampleText.trim()) return;
    setPreviewingAudio(true);
    setFeedback(null);
    try {
      const prevRes = await fetch('/api/v1/podcast/admin/pronunciation/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ text: sampleText, entries }),
      });
      const prevData = await prevRes.json();
      const normalized = prevData?.normalizedText || sampleText;
      setPreviewResult({
        normalizedText: normalized,
        replacementsApplied: prevData?.replacementsApplied || [],
      });

      const ttsRes = await fetch('/api/v1/a11y/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: normalized.slice(0, 600), articleSlug: 'pronunciation_preview' }),
      });
      const ttsData = await ttsRes.json();
      if (!ttsRes.ok || !ttsData?.audioBase64) {
        setFeedback({
          ok: false,
          text: ttsData?.error || 'سرویس تولید صدای آزمایشی روی سرور در دسترس نیست؛ خروجی متنی نرمال‌سازی آماده است.',
        });
        return;
      }
      const binary = atob(ttsData.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: ttsData.mimeType || 'audio/wav' });
      const url = URL.createObjectURL(blob);
      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audio = new Audio(url);
      audioRef.current = audio;
      await audio.play();
    } catch {
      setFeedback({ ok: false, text: 'خطا در پخش پیش‌نمایش صوتی.' });
    } finally {
      setPreviewingAudio(false);
    }
  };

  const filteredEntries = entries.filter((e) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      e.term.toLowerCase().includes(q) ||
      e.spokenForm.toLowerCase().includes(q) ||
      (e.notes || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 text-right font-sans" dir="rtl">
      {/* Intro */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--badge-bg)] border border-[var(--border-active)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-[var(--text-main)]">
              فرهنگ تلفظ فارسی و نگاشت آوایی برندها و اصطلاحات (TTS)
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
              عبارت‌های تخصصی، نام برندها، اختصارات انگلیسی و اعداد را به صورت آوایی فارسی تعریف کنید تا پیش از ارسال به موتور تولید صدا جایگزین شوند.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDictionary()}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>بازخوانی</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveDictionary(entries)}
            className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:opacity-95 text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'در حال ذخیره...' : 'ذخیره کل تغییرات'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs font-bold flex items-center gap-2 border ${
            feedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Live Pronunciation Sandbox */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
          <h4 className="text-xs font-bold text-[var(--text-main)]">
            پیش‌نمایش زنده نرمال‌سازی متن و تست تلفظ پیش از تولید اپیزود
          </h4>
          <span className="text-[11px] text-[var(--text-muted)]">
            {toPersianDigits(entries.filter((e) => e.enabled).length)} قانون فعال
          </span>
        </div>

        <textarea
          rows={2}
          aria-label="متن نمونه برای آزمایش نرمال‌سازی و تلفظ"
          value={sampleText}
          onChange={(e) => setSampleText(e.target.value)}
          placeholder="متن نمونه شامل کلمات تخصصی یا برندها را وارد کنید..."
          className="w-full p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs leading-relaxed"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRunTextPreview()}
            className="px-3.5 py-2 rounded-xl border border-[var(--border-active)] bg-[var(--accent-soft)] text-[var(--accent-text)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>پیش‌نمایش تبدیل متنی</span>
          </button>

          <button
            type="button"
            disabled={previewingAudio}
            onClick={() => void handlePreviewAudio()}
            className="px-3.5 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>{previewingAudio ? 'در حال تولید صدا...' : 'پخش آزمایشی صوتی (TTS)'}</span>
          </button>
        </div>

        {previewResult && (
          <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2 text-xs">
            <div className="text-[11px] font-bold text-[var(--text-muted)]">خروجی نهایی ارسال‌شده به موتور TTS:</div>
            <p className="leading-relaxed text-[var(--text-main)] font-medium">{previewResult.normalizedText}</p>
            {previewResult.replacementsApplied.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {previewResult.replacementsApplied.map((rep, i) => (
                  <span
                    key={`${rep.term}-${i}`}
                    className="px-2 py-0.5 rounded-md bg-[var(--badge-bg)] border border-[var(--border-color)] text-[11px]"
                  >
                    <span className="font-mono" dir="ltr">{rep.term}</span> ← {rep.spokenForm} ({toPersianDigits(rep.count)}×)
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add New Rule */}
      <form
        onSubmit={(e) => void handleAddEntry(e)}
        className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3 shadow-sm"
      >
        <h4 className="text-xs font-bold text-[var(--text-main)]">افزودن واژه یا مخفف جدید</h4>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <div className="md:col-span-3">
            <input
              type="text"
              aria-label="عبارت یا مخفف جدید"
              value={newTerm}
              onChange={(e) => setNewTerm(e.target.value)}
              placeholder="عبارت در متن (مثلاً OLED یا USB-C)"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]"
            />
          </div>
          <div className="md:col-span-4">
            <input
              type="text"
              aria-label="تلفظ گفتاری فارسی"
              value={newSpoken}
              onChange={(e) => setNewSpoken(e.target.value)}
              placeholder="تلفظ گفتاری فارسی (مثلاً اُ لِد)"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]"
            />
          </div>
          <div className="md:col-span-3">
            <input
              type="text"
              aria-label="توضیح کوتاه واژه (اختیاری)"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="توضیح کوتاه (اختیاری)"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2 px-3 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>افزودن</span>
            </button>
          </div>
        </div>
      </form>

      {/* Rules List */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[var(--border-color)]">
          <h4 className="text-xs font-bold text-[var(--text-main)]">
            فهرست واژگان فرهنگ تلفظ ({toPersianDigits(filteredEntries.length)})
          </h4>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="جستجو در واژگان فرهنگ تلفظ"
               value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در عبارت یا تلفظ..."
              className="w-full pr-8 pl-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs"
            />
          </div>
        </div>

        <div className="space-y-2">
          {filteredEntries.map((entry) => (
            <div
              key={entry.id}
              className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center text-xs"
            >
              <div className="md:col-span-3">
                <input
                  type="text"
                  aria-label={`عبارت اصلی واژه ${entry.term}`}
                   value={entry.term}
                  onChange={(e) => handleUpdateField(entry.id, { term: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono font-bold"
                />
              </div>
              <div className="md:col-span-4">
                <input
                  type="text"
                  aria-label={`تلفظ فارسی واژه ${entry.term}`}
                   value={entry.spokenForm}
                  onChange={(e) => handleUpdateField(entry.id, { spokenForm: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]"
                />
              </div>
              <div className="md:col-span-3">
                <input
                  type="text"
                  aria-label={`یادداشت واژه ${entry.term}`}
                   value={entry.notes || ''}
                  placeholder="یادداشت..."
                  onChange={(e) => handleUpdateField(entry.id, { notes: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)]"
                />
              </div>
              <div className="md:col-span-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleUpdateField(entry.id, { enabled: !entry.enabled })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    entry.enabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)]'
                  }`}
                >
                  {entry.enabled ? 'فعال' : 'غیرفعال'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteEntry(entry.id)}
                  title="حذف عبارت"
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
