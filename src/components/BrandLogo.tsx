export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 shrink-0 select-none">
      <svg
        width={compact ? 22 : 26}
        height={compact ? 22 : 26}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M5 23L3.5 10.5L10.5 15.5L16 6L21.5 15.5L28.5 10.5L27 23H5Z"
          fill="#C95F36"
          fillOpacity="0.22"
          stroke="#2F2822"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <rect x="6" y="25" width="20" height="2.6" rx="1.2" fill="#2F2822" />
        <circle cx="16" cy="5" r="2" fill="#C95F36" stroke="#2F2822" strokeWidth="1.2" />
      </svg>
      {!compact && (
        <span className="font-display text-[15px] font-bold tracking-[0.1em] text-[#2A241F] whitespace-nowrap">
          UNIVERSAL KING
        </span>
      )}
    </div>
  );
}
