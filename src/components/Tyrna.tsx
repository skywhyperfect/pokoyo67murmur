// Маскот «Тырна» — журавль-страж Сырдарьи: стоит в воде, в синей каске спасателя.
export function Tyrna({ size = 48, title = "Тырна — Сыр Сақшысы" }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={title} className="tyrna">
      <title>{title}</title>
      {/* вода */}
      <path d="M4 54c5 0 5-3 10-3s5 3 10 3 5-3 10-3 5 3 10 3 5-3 10-3 5 3 6 3v6H4z" fill="var(--river-water, #4a90c2)" />
      {/* ноги */}
      <path d="M30 40v13M35 40v13" stroke="#12324a" strokeWidth="2.2" strokeLinecap="round" />
      {/* тело */}
      <path d="M22 30c0-7 6-11 13-11 6 0 10 4 11 9 1 6-3 12-11 13-8 1-13-4-13-11z" fill="#ffffff" stroke="#12324a" strokeWidth="2.2" />
      {/* хвост — тёмные перья */}
      <path d="M22 31c-4 2-7 6-8 10 4-1 8-3 10-6" fill="#12324a" />
      {/* шея */}
      <path d="M40 21c1-5 1-9 0-12" stroke="#12324a" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      {/* голова */}
      <circle cx="41" cy="8" r="4.5" fill="#ffffff" stroke="#12324a" strokeWidth="2.2" />
      {/* красная шапочка журавля */}
      <path d="M38.5 5.5a4.5 4.5 0 0 1 5 0" stroke="#c92a2a" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      {/* каска спасателя */}
      <path d="M36 6c0-4 10-5 10 0z" fill="#1c6fd1" stroke="#12324a" strokeWidth="1.4" />
      {/* клюв */}
      <path d="M45 8.5l9 1.5-9 1" fill="#f2b705" stroke="#12324a" strokeWidth="1.2" strokeLinejoin="round" />
      {/* глаз */}
      <circle cx="42.5" cy="8" r="1" fill="#12324a" />
    </svg>
  );
}
