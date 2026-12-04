// Маскот команды — Покойо: он же голос помощника для жителей (чат и Telegram-бот).
export function Mascot({ size = 48, variant = "wink", title = "Покойо — Сыр Сақшысы" }: { size?: number; variant?: "wink" | "cheer"; title?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/pocoyo-${variant}.png`} alt={title} height={size} className="mascot" style={{ height: size, width: "auto" }} />;
}
