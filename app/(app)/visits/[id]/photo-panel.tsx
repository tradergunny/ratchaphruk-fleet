"use client";

import { Camera, ImagePlus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { shrinkPhoto } from "@/lib/photo-resize";
import type { PhotoError } from "@/lib/photos";
import { addPhotoAction, removePhotoAction } from "./actions";

/** A photo as the panel shows it. */
export type PanelPhoto = {
  id: string;
  width: number;
  height: number;
  /** Who added it and when, already written out. */
  caption: string;
  /** This person may remove it while the Visit is open. */
  mine: boolean;
};

// Sized for a shared tablet used with dirty hands: big targets, big text.
const TOUCH_BUTTON = "h-14 rounded-[14px] px-6 text-lg";

/**
 * The photos on one Visit (issue 26): take one with the Tablet's camera or
 * choose some from the device. Each is made smaller here before it is sent.
 * Removing one asks first. Nothing changes once the Visit is closed.
 */
export function PhotoPanel({ visitId, photos, canChange }: { visitId: string; photos: PanelPhoto[]; canChange: boolean }) {
  const t = useTranslations();
  const camera = useRef<HTMLInputElement>(null);
  const device = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<PhotoError | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [removing, startRemoving] = useTransition();

  async function send(files: FileList | null) {
    const list = [...(files ?? [])];
    if (list.length === 0) return;
    setError(null);
    // One after another: each is small, and a slow connection copes better.
    for (const [index, file] of list.entries()) {
      setSending({ done: index, total: list.length });
      const small = await shrinkPhoto(file);
      if (!small) {
        setError("photoInvalid");
        continue;
      }
      const form = new FormData();
      form.append("photo", small, "photo.jpg");
      const result = await addPhotoAction(visitId, form).catch(() => ({ error: "photoTooLarge" as const }));
      if (result.error) {
        setError(result.error);
        if (result.error !== "photoInvalid") break;
      }
    }
    setSending(null);
    if (camera.current) camera.current.value = "";
    if (device.current) device.current.value = "";
  }

  function remove(photoId: string) {
    setError(null);
    startRemoving(async () => {
      const result = await removePhotoAction(visitId, photoId);
      if (result.error) setError(result.error);
      setConfirming(null);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {photos.length === 0 ? (
        <p className="rounded-[16px] bg-muted px-4 py-4 text-muted-foreground">{t("photos.none")}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo) => (
            <li key={photo.id} className="flex flex-col gap-1">
              <div className="relative">
                <a href={`/photos/${photo.id}`} target="_blank" rel="noreferrer" aria-label={t("photos.open")}>
                  {/* An authenticated image: served by /photos/[id] to this person only. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/photos/${photo.id}`}
                    alt={photo.caption}
                    width={photo.width}
                    height={photo.height}
                    loading="lazy"
                    className="aspect-[4/3] w-full rounded-[14px] bg-muted object-cover"
                  />
                </a>
                {canChange && photo.mine && confirming !== photo.id && (
                  <button
                    type="button"
                    onClick={() => setConfirming(photo.id)}
                    aria-label={t("photos.remove")}
                    className="absolute top-2 right-2 grid size-11 place-items-center rounded-full bg-black/60 text-white hover:bg-black/75"
                  >
                    <X className="size-5" aria-hidden />
                  </button>
                )}
                {confirming === photo.id && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-[14px] bg-black/70 p-2 text-center text-white">
                    <span className="font-medium">{t("photos.confirmRemove")}</span>
                    <span className="flex gap-2">
                      <Button type="button" variant="destructive" disabled={removing} onClick={() => remove(photo.id)}>
                        {t("photos.remove")}
                      </Button>
                      <Button type="button" variant="secondary" disabled={removing} onClick={() => setConfirming(null)}>
                        {t("photos.keep")}
                      </Button>
                    </span>
                  </div>
                )}
              </div>
              <span className="text-sm text-muted-foreground">{photo.caption}</span>
            </li>
          ))}
        </ul>
      )}

      {canChange && (
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={camera}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(event) => send(event.target.files)}
          />
          <input
            ref={device}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(event) => send(event.target.files)}
          />
          <Button type="button" className={TOUCH_BUTTON} disabled={sending != null} onClick={() => camera.current?.click()}>
            <Camera className="size-5" aria-hidden />
            {t("photos.take")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className={TOUCH_BUTTON}
            disabled={sending != null}
            onClick={() => device.current?.click()}
          >
            <ImagePlus className="size-5" aria-hidden />
            {t("photos.choose")}
          </Button>
          {sending && (
            <span className="text-muted-foreground" role="status">
              {t("photos.sending", { done: sending.done + 1, total: sending.total })}
            </span>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-[14px] bg-destructive/10 px-4 py-3 font-medium text-destructive">
          {t(`errors.${error}`)}
        </p>
      )}
    </div>
  );
}
