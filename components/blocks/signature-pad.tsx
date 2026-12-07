"use client";

import { Eraser } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  cleanSignature,
  SIGNATURE_HEIGHT,
  SIGNATURE_WIDTH,
  strokesToPath,
} from "@/lib/signature";

type Point = [number, number];

/**
 * Sign with a finger (decision 27). Each stroke is kept as points inside the
 * signature's box and handed up as path data (lib/signature.ts) once there
 * is enough ink to be a signature, else null.
 */
export function SignaturePad({ onChange }: { onChange: (path: string | null) => void }) {
  const t = useTranslations("handover");
  // The strokes live in a ref, so lifting the finger reports every point
  // drawn; the state copy is what is shown.
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const ink = useRef<Point[][]>([]);
  const drawing = useRef(false);
  const draw = (next: Point[][]) => {
    ink.current = next;
    setStrokes(next);
  };

  const at = (event: React.PointerEvent<SVGSVGElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return [
      ((event.clientX - box.left) / box.width) * SIGNATURE_WIDTH,
      ((event.clientY - box.top) / box.height) * SIGNATURE_HEIGHT,
    ];
  };

  const lift = () => {
    drawing.current = false;
    onChange(cleanSignature(strokesToPath(ink.current)));
  };

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="relative">
        <svg
          viewBox={`0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`}
          role="img"
          aria-label={t("signHere")}
          className="aspect-[3/1] w-full cursor-crosshair touch-none rounded-[16px] bg-card ring-2 ring-border"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            drawing.current = true;
            draw([...ink.current, [at(event)]]);
          }}
          onPointerMove={(event) => {
            if (!drawing.current) return;
            draw([...ink.current.slice(0, -1), [...(ink.current.at(-1) ?? []), at(event)]]);
          }}
          onPointerUp={lift}
          onPointerCancel={lift}
        >
          <line
            x1={30}
            x2={SIGNATURE_WIDTH - 30}
            y1={SIGNATURE_HEIGHT - 40}
            y2={SIGNATURE_HEIGHT - 40}
            className="stroke-border"
            strokeWidth={2}
            strokeDasharray="8 8"
          />
          <path
            d={strokesToPath(strokes)}
            fill="none"
            className="stroke-foreground"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {strokes.length === 0 && (
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-lg text-muted-foreground">
            {t("signHere")}
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        className="h-12 self-end px-4 text-base"
        disabled={strokes.length === 0}
        onClick={() => {
          draw([]);
          onChange(null);
        }}
      >
        <Eraser className="size-5" aria-hidden />
        {t("clear")}
      </Button>
    </div>
  );
}

/** A saved signature, drawn as it was signed. */
export function SignatureImage({ path, label }: { path: string; label: string }) {
  return (
    <svg
      viewBox={`0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`}
      role="img"
      aria-label={label}
      className="aspect-[3/1] w-full max-w-sm rounded-[12px] bg-card ring-1 ring-border"
    >
      <path d={path} fill="none" className="stroke-foreground" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
