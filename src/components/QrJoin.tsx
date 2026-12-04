"use client";

import QRCode from "qrcode";
import { useEffect, useState, useSyncExternalStore } from "react";
import { villages } from "@/data/syr";
import { useLang } from "@/lib/i18n";

const noSubscribe = () => () => {};

/** QR для жюри: сканирует телефоном → открывается экран жителя выбранного села → SOS виден в штабе. */
export function QrJoin({ villageId, compact = false }: { villageId: string; compact?: boolean }) {
  const { lang, t } = useLang();
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const url = origin ? `${origin}/?tab=citizen&v=${villageId}` : "";
  const [svg, setSvg] = useState<{ url: string; svg: string } | null>(null);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f2c35", light: "#ffffff" } })
      .then((s) => alive && setSvg({ url, svg: s }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [url]);

  const v = villages.find((x) => x.id === villageId);
  const vName = v ? (lang === "kk" ? v.nameKk : v.nameRu) : "";

  return (
    <div className={`qr${compact ? " qr-compact" : ""}`}>
      <div className="qr-code" aria-hidden="true" dangerouslySetInnerHTML={svg?.url === url ? { __html: svg.svg } : undefined} />
      <div>
        <p className="qr-title">{t(`${vName} тұрғыны болыңыз`, `Станьте жителем: ${vName}`)}</p>
        <p className="qr-text">
          {t(
            "Телефон камерасымен сканерлеңіз де, SOS басыңыз — сигнал штаб экранында бірден шығады.",
            "Отсканируйте камерой телефона и нажмите SOS — сигнал сразу появится на экране штаба.",
          )}
        </p>
        {url && !compact && (
          <a className="qr-link" href={url} target="_blank" rel="noreferrer">
            {url.replace(/^https?:\/\//, "")}
          </a>
        )}
      </div>
    </div>
  );
}
