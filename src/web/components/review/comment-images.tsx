import { X } from "lucide-react";
import type { ClipboardEvent, DragEvent } from "react";
import { toast } from "sonner";
import { MAX_COMMENT_IMAGE_BYTES, MAX_COMMENT_IMAGES } from "../../../core/store";

function readDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the image"));
    reader.readAsDataURL(file);
  });
}

function imageFiles(list: FileList | DataTransferItemList | undefined | null): File[] {
  if (!list) return [];
  const files = list instanceof FileList ? [...list] : [...list].filter((i) => i.kind === "file").map((i) => i.getAsFile());
  return files.filter((f): f is File => Boolean(f) && /^image\/(png|jpeg|webp|gif)$/.test(f!.type));
}

/**
 * Handlers for a comment box that take pasted or dropped images and hand them on as data URLs, keeping the total
 * under the cap. Text pastes and drops pass through untouched.
 */
export function imageInput(count: number, onAdd: (urls: string[]) => void) {
  const take = async (files: File[]) => {
    const room = MAX_COMMENT_IMAGES - count;
    if (files.length > room) toast.error(`A comment can have up to ${MAX_COMMENT_IMAGES} images`);
    const fit = files.slice(0, Math.max(0, room));
    const small = fit.filter((f) => f.size <= MAX_COMMENT_IMAGE_BYTES);
    if (small.length < fit.length) toast.error("Images can be up to 10 MB");
    if (small.length) onAdd(await Promise.all(small.map(readDataUrl)));
  };
  return {
    onPaste(e: ClipboardEvent) {
      const files = imageFiles(e.clipboardData?.items);
      if (!files.length) return;
      e.preventDefault();
      void take(files);
    },
    onDragOver(e: DragEvent) {
      if ([...e.dataTransfer.items].some((i) => i.kind === "file")) e.preventDefault();
    },
    onDrop(e: DragEvent) {
      const files = imageFiles(e.dataTransfer.files);
      if (!files.length) return;
      e.preventDefault();
      void take(files);
    },
  };
}

/** A row of image thumbnails; each opens full size in a new tab, and has a remove button when `onRemove` is given. */
export function ImageStrip({ urls, onRemove }: { urls: string[]; onRemove?(index: number): void }) {
  if (!urls.length) return null;
  return (
    <div className="fc-images" onClick={(e) => e.stopPropagation()}>
      {urls.map((url, i) => (
        <span key={url} className="img">
          {/* Browsers refuse to open data URLs in a tab, so images that aren't saved yet aren't links. */}
          {url.startsWith("data:") ? (
            <img src={url} alt={`Attached image ${i + 1}`} />
          ) : (
            <a href={url} target="_blank" rel="noreferrer" title="Open full size">
              <img src={url} alt={`Attached image ${i + 1}`} />
            </a>
          )}
          {onRemove && (
            <button type="button" className="x" aria-label={`Remove image ${i + 1}`} onClick={() => onRemove(i)}>
              <X className="fc-i xs" />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}
