export function Marquee({ items, className = '' }: { items: string[]; className?: string }) {
  const track = [...items, ...items];
  return (
    <div className={`overflow-hidden whitespace-nowrap ${className}`}>
      <div className="inline-flex animate-marquee">
        {track.map((t, i) => (
          <span key={i} className="flex items-center">
            <span className="px-6 text-sm font-semibold uppercase tracking-[0.25em]">{t}</span>
            <span className="h-1.5 w-1.5 rounded-full bg-saffron" aria-hidden />
          </span>
        ))}
      </div>
    </div>
  );
}
