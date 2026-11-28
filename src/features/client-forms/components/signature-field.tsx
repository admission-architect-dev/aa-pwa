"use client";

import clsx from "clsx";
import { type PointerEvent, useEffect, useRef, useState } from "react";

import { TextField } from "@/components/forms/text-field";
import { ERROR_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { ESIGN_STATEMENT, MAX_POINTS, PAD_HEIGHT, PAD_WIDTH } from "../signature";

export type SignatureValue = { name: string; method: "drawn" | "typed"; strokes: [number, number][][]; agree: boolean };

export const EMPTY_SIGNATURE: SignatureValue = { name: "", method: "drawn", strokes: [], agree: false };

function draw(canvas: HTMLCanvasElement, strokes: [number, number][][]) {
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, PAD_WIDTH, PAD_HEIGHT);
  context.lineWidth = 3;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = getComputedStyle(canvas).color;
  for (const stroke of strokes) {
    const [first, ...rest] = stroke;
    if (!first) continue;
    context.beginPath();
    context.moveTo(first[0], first[1]);
    for (const [x, y] of rest.length ? rest : [[first[0] + 1, first[1]] as const]) context.lineTo(x, y);
    context.stroke();
  }
}

/**
 * R100 e-signature: typed full name, then a signature drawn with finger, pen
 * or mouse, or the typed name adopted as the signature (keyboard and screen
 * reader users), then the e-signature statement. Field names match the
 * server's error paths (signature.name, signature.strokes, signature.agree).
 */
export function SignatureField({
  value,
  onChange,
  errors,
  nameLabel = "Your full name",
  idPrefix,
}: {
  value: SignatureValue;
  onChange: (value: SignatureValue) => void;
  errors: Record<string, string>;
  nameLabel?: string;
  idPrefix: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const current = useRef<[number, number][] | null>(null);
  const [drawing, setDrawing] = useState(false);
  const points = value.strokes.reduce((sum, s) => sum + s.length, 0);

  useEffect(() => {
    if (canvasRef.current) draw(canvasRef.current, value.strokes);
  }, [value.strokes, value.method]);

  function pointFrom(event: PointerEvent<HTMLCanvasElement>): [number, number] {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.round(((event.clientX - box.left) / box.width) * PAD_WIDTH);
    const y = Math.round(((event.clientY - box.top) / box.height) * PAD_HEIGHT);
    return [Math.min(PAD_WIDTH, Math.max(0, x)), Math.min(PAD_HEIGHT, Math.max(0, y))];
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (points >= MAX_POINTS) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    current.current = [pointFrom(event)];
    setDrawing(true);
    onChange({ ...value, strokes: [...value.strokes, current.current] });
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const stroke = current.current;
    if (!stroke || points >= MAX_POINTS) return;
    const next = pointFrom(event);
    const last = stroke[stroke.length - 1];
    // Skip tiny moves so a signature stays well under the point limit.
    if (last && Math.abs(last[0] - next[0]) + Math.abs(last[1] - next[1]) < 3) return;
    stroke.push(next);
    onChange({ ...value, strokes: [...value.strokes.slice(0, -1), [...stroke]] });
  }

  function end() {
    current.current = null;
    setDrawing(false);
  }

  const padError = errors["signature.strokes"];
  return (
    <div className="flex flex-col gap-5">
      <TextField
        name="signature.name"
        label={nameLabel}
        required
        autoComplete="name"
        maxLength={120}
        value={value.name}
        onChange={(event) => onChange({ ...value, name: event.currentTarget.value })}
        error={errors["signature.name"]}
      />

      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-semibold text-ink">Signature</legend>
        <div className="flex flex-wrap gap-5 text-sm">
          {(
            [
              ["drawn", "Draw it"],
              ["typed", "Use my typed name"],
            ] as const
          ).map(([method, label]) => (
            <label key={method} className="flex items-center gap-2">
              <input type="radio" name={`${idPrefix}-method`} checked={value.method === method} onChange={() => onChange({ ...value, method })} className="size-5 accent-brand" />
              {label}
            </label>
          ))}
        </div>

        {value.method === "drawn" ? (
          <div className="flex flex-col gap-2">
            <p id={`${idPrefix}-pad-hint`} className="text-sm text-ink-muted">
              Sign inside the box with your finger, a pen or the mouse.
            </p>
            <canvas
              ref={canvasRef}
              width={PAD_WIDTH}
              height={PAD_HEIGHT}
              role="img"
              aria-label={value.strokes.length ? "Your drawn signature" : "Empty signature box"}
              aria-describedby={`${idPrefix}-pad-hint${padError ? ` ${idPrefix}-pad-error` : ""}`}
              onPointerDown={start}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              className={clsx(
                "aspect-[3/1] w-full max-w-xl touch-none rounded-lg border-2 border-dashed bg-surface text-brand-strong",
                drawing ? "cursor-crosshair" : "cursor-pointer",
                padError ? "border-danger" : "border-line-strong",
              )}
            />
            <div>
              <Button type="button" variant="secondary" onClick={() => onChange({ ...value, strokes: [] })} disabled={!value.strokes.length}>
                Clear signature
              </Button>
            </div>
            {padError ? (
              <p id={`${idPrefix}-pad-error`} className={ERROR_CLASS}>
                {padError}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="max-w-xl rounded-lg border border-line bg-surface px-4 py-3 text-3xl italic text-brand-strong" aria-label="Your typed signature">
            {value.name.trim() || "Type your name above"}
          </p>
        )}
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label className="flex items-start gap-3 text-sm text-ink">
          <input
            type="checkbox"
            name="signature.agree"
            required
            checked={value.agree}
            onChange={(event) => onChange({ ...value, agree: event.currentTarget.checked })}
            aria-invalid={errors["signature.agree"] ? true : undefined}
            aria-describedby={errors["signature.agree"] ? `${idPrefix}-agree-error` : undefined}
            className="mt-0.5 size-5 shrink-0 accent-brand"
          />
          <span>
            {ESIGN_STATEMENT} <span className="font-semibold">Required.</span>
          </span>
        </label>
        {errors["signature.agree"] ? (
          <p id={`${idPrefix}-agree-error`} className={ERROR_CLASS}>
            {errors["signature.agree"]}
          </p>
        ) : null}
      </div>
    </div>
  );
}
