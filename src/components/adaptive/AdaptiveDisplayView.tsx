import React, { useEffect, useMemo, useState } from "react";
import type { AdaptiveExperienceConfig } from "../../types/adaptiveExperience";
import { getActiveAdaptivePlaylist } from "../../utils/adaptiveExperience";
export const AdaptiveDisplayView: React.FC<{ config: AdaptiveExperienceConfig }> = ({ config }) => {
  const playlist = useMemo(() => getActiveAdaptivePlaylist(config), [config]);
  const [activeIndex, setActiveIndex] = useState(0);
  useEffect(() => { setActiveIndex(0); }, [playlist.map((item) => item.id).join("|")]);
  const current = playlist.length ? playlist[activeIndex % playlist.length] : null;
  useEffect(() => {
    if (!current || playlist.length < 2) return;
    const timer = window.setTimeout(() => setActiveIndex((index) => (index + 1) % playlist.length), current.durationSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [current?.id, current?.durationSeconds, playlist.length]);
  return <main dir="rtl" aria-label="نمایش تبلیغاتی گُردیه" data-testid="adaptive-display-view" className="fixed inset-0 z-[10000] flex min-h-screen flex-col overflow-hidden bg-[#07110d] text-white">
    {current ? <>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        {current.mediaType === "video"
          ? <video key={current.id} src={current.mediaUrl} autoPlay muted loop playsInline preload="auto" aria-label={current.title} className="h-full w-full object-contain" />
          : <img key={current.id} src={current.mediaUrl} alt={current.title} className="h-full w-full object-contain" loading="eager" decoding="async" />}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent px-6 pb-8 pt-24 sm:px-12">
          <h1 className="text-2xl font-black sm:text-4xl">{current.title}</h1><p className="mt-3 text-xs font-semibold text-white/65 sm:text-sm">گُردیه · تجربه‌ای برای نمایشگرهای بزرگ</p>
        </div>
      </div>
      {playlist.length > 1 && <div className="flex h-1 shrink-0 bg-white/10" aria-hidden="true"><div className="h-full bg-amber-400 transition-[width] duration-500" style={{ width: `${((activeIndex + 1) / playlist.length) * 100}%` }} /></div>}
    </> : <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="text-2xl font-black">محتوای زمان‌بندی‌شده‌ای برای نمایش وجود ندارد</div><p className="max-w-xl text-sm leading-8 text-white/65">برای ادامه، زمان‌بندی محتوا را در پنل مدیریت بررسی کنید یا به فروشگاه برگردید.</p>
      <a href="/?experience=commerce" className="rounded-xl border border-white/25 px-5 py-3 text-sm font-bold hover:bg-white/10">بازگشت به فروشگاه</a>
    </div>}
  </main>;
};