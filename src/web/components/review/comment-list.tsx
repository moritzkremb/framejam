import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Menu, MenuItem } from "@/components/menu";
import { imageInput, ImageStrip } from "@/components/review/comment-images";
import { formatTime, type ReviewComment } from "@/lib/api";
import { cn } from "@/lib/utils";

export function whenLabel(c: Pick<ReviewComment, "wholeVideo" | "time" | "endTime">) {
  if (c.wholeVideo) return "Whole video";
  return c.endTime !== undefined ? `${formatTime(c.time)} – ${formatTime(c.endTime)}` : formatTime(c.time);
}

function CommentItem({
  comment,
  index,
  label,
  editable,
  selected,
  imageUrl,
  onSelect,
  onSave,
  onDelete,
}: {
  comment: ReviewComment;
  index: number;
  label: string;
  editable: boolean;
  selected: boolean;
  imageUrl(file: string): string;
  onSelect(): void;
  /** `images`: file names kept, data URLs added. */
  onSave(text: string, images: string[]): Promise<void>;
  onDelete(): Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(comment.text);
  const [images, setImages] = useState(comment.images ?? []);
  const shown = (list: string[]) => list.map((f) => (f.startsWith("data:") ? f : imageUrl(f)));
  const drop = imageInput(images.length, (urls) => setImages((list) => [...list, ...urls]));
  const cancel = () => {
    setText(comment.text);
    setImages(comment.images ?? []);
    setEditing(false);
  };
  const save = async () => {
    await onSave(text, images);
    setEditing(false);
  };
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selected]);
  return (
    <li
      ref={ref}
      data-testid="comment-card"
      className={cn("fc-item", !editable && "is-sent", selected && "is-active")}
      onClick={() => !editing && onSelect()}
    >
      <span className={cn("fc-num", editable ? "draft" : "sent")}>{index}</span>
      <div style={{ minWidth: 0 }}>
        <div className="top">
          <span className="when">{label}</span>
        </div>
        {editing ? (
          <div className="fc-edit" onClick={(e) => e.stopPropagation()} onDragOver={drop.onDragOver} onDrop={drop.onDrop}>
            <textarea
              autoFocus
              onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
              value={text}
              title="Paste or drop an image to attach it"
              onPaste={drop.onPaste}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={async (e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (text.trim()) await save();
                }
                if (e.key === "Escape") cancel();
              }}
            />
            <ImageStrip urls={shown(images)} onRemove={(i) => setImages((list) => list.filter((_, k) => k !== i))} />
            <div className="fc-row" style={{ justifyContent: "flex-end", gap: 4 }}>
              <button
                type="button"
                className="fc-btn ghost sm"
                onClick={cancel}
              >
                Cancel
              </button>
              <button
                type="button"
                className="fc-btn sm"
                disabled={!text.trim()}
                onClick={() => void save()}
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="body">{comment.text}</p>
            <ImageStrip urls={shown(comment.images ?? [])} />
          </>
        )}
      </div>
      {editable && !editing ? (
        <span onClick={(e) => e.stopPropagation()}>
          <Menu
            label="Comment actions"
            trigger={
              <button type="button" className="fc-btn ghost icon sm round" aria-label="Comment actions">
                <MoreHorizontal className="fc-i sm" />
              </button>
            }
          >
            <MenuItem icon={<Pencil className="fc-i sm" />} onSelect={() => setEditing(true)}>
              Edit
            </MenuItem>
            <MenuItem danger icon={<Trash2 className="fc-i sm" />} onSelect={() => void onDelete()}>
              Delete
            </MenuItem>
          </Menu>
        </span>
      ) : (
        <span />
      )}
    </li>
  );
}

/** The comments on the version you're watching, one card under another. Editable while the version is open, greyed once finished. */
export function CommentList({
  comments,
  editable,
  selectedId,
  label = whenLabel,
  imageUrl,
  onSelect,
  onSave,
  onDelete,
}: {
  comments: ReviewComment[];
  editable: boolean;
  selectedId: string | null;
  /** Where the comment is, e.g. "0:04.2" or "Panel 3". */
  label?(c: ReviewComment): string;
  imageUrl(file: string): string;
  onSelect(c: ReviewComment): void;
  onSave(c: ReviewComment, text: string, images: string[]): Promise<void>;
  onDelete(c: ReviewComment): Promise<void>;
}) {
  return (
    <ul className="fc-thread cards">
      {comments.map((c, i) => (
        <CommentItem
          key={c.id}
          comment={c}
          index={i + 1}
          label={label(c)}
          editable={editable}
          selected={selectedId === c.id}
          imageUrl={imageUrl}
          onSelect={() => onSelect(c)}
          onSave={(t, imgs) => onSave(c, t, imgs)}
          onDelete={() => onDelete(c)}
        />
      ))}
    </ul>
  );
}
