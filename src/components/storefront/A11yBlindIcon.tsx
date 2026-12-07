import React from 'react';

export interface A11yBlindIconProps {
  className?: string;
  strokeWidth?: number;
}

/**
 * آیکون اختصاصی دسترس‌پذیری ویژه نابینایان و کم‌بینایان:
 * ترکیب چشم هوشمند با خط خوانش و امواج صوتی برای تشخیص فوری و بدون ابهام در هدر و پنل.
 */
export const A11yBlindIcon: React.FC<A11yBlindIconProps> = ({
  className = 'w-5 h-5',
  strokeWidth = 1.8,
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {/* Curved eye contour (left / upper vision arc) */}
    <path d="M2.5 12c2.1-4.1 5.6-6.2 9.5-6.2 1.8 0 3.5.4 5 1.2" />
    <path d="M2.5 12c2.1 4.1 5.6 6.2 9.5 6.2 1.7 0 3.3-.4 4.7-1.1" />
    {/* Subtle pupil dot */}
    <circle cx="11.2" cy="12" r="2.2" />
    {/* Crisp diagonal low-vision slash across top-left to lower-center */}
    <path d="M5.2 18.2 14.8 5.8" />
    {/* Two clean acoustic soundwave arcs representing voice / screen reader */}
    <path d="M17.8 9.2a4.3 4.3 0 0 1 0 5.6" />
    <path d="M20.3 7.2a7.2 7.2 0 0 1 0 9.6" />
  </svg>
);
