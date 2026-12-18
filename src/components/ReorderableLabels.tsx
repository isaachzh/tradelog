import { useEffect, useRef, useState } from 'react';
import { GripVertical, X } from 'lucide-react';
import { moveArrayItem } from '../lib/tradeDefaults';

interface Props {
  items: readonly string[];
  onReorder: (next: string[]) => Promise<void>;
  onRename: (from: string, to: string) => Promise<void>;
  colorFor?: (item: string) => string | undefined;
  onColorChange?: (item: string, color: string) => Promise<void> | void;
  onDelete?: (item: string) => Promise<void> | void;
}

export function ReorderableLabels({ items, onReorder, onRename, colorFor, onColorChange, onDelete }: Props) {
  const [ordered, setOrdered] = useState([...items]);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState('');
  // Saves serialize through this chain so a second rename/reorder during a slow
  // write queues behind it instead of being dropped — and text inputs never lock.
  // (Disabling inputs mid-save moved focus to <body> on every slow
  // round-trip, making the list unusable until the write resolved.)
  const saveChainRef = useRef(Promise.resolve());
  const orderedRef = useRef([...items]);
  const dragIndexRef = useRef<number | null>(null);
  const dragStartRef = useRef<string[]>([]);

  useEffect(() => {
    if (dragIndexRef.current != null || saving) return;
    orderedRef.current = [...items];
    setOrdered([...items]);
  }, [items, saving]);

  const saveOrder = async (previous: string[], next: string[]) => {
    if (previous.every((item, index) => item === next[index])) return;
    const run = async (): Promise<void> => {
      setSaving(true);
      setMessage('Saving order…');
      try {
        await onReorder(next);
        setMessage('Order saved');
      } catch (error) {
        console.error('Could not save label order', error);
        orderedRef.current = previous;
        setOrdered(previous);
        setMessage('Could not save the new order');
      } finally {
        setSaving(false);
      }
    };
    saveChainRef.current = saveChainRef.current.then(run, run);
    await saveChainRef.current;
  };

  const move = async (from: number, to: number) => {
    if (saving || from === to || to < 0 || to >= ordered.length) return;
    const previous = orderedRef.current;
    const next = moveArrayItem(previous, from, to);
    orderedRef.current = next;
    setOrdered(next);
    await saveOrder(previous, next);
  };

  const beginDrag = (event: React.PointerEvent<HTMLButtonElement>, index: number, item: string) => {
    if (saving || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragStartRef.current = [...orderedRef.current];
    dragIndexRef.current = index;
    setDragging(item);
    setMessage(`Moving ${item}`);
  };

  const continueDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const from = dragIndexRef.current;
    if (from == null) return;
    event.preventDefault();
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-reorder-index]');
    const to = Number(row?.dataset.reorderIndex);
    if (!Number.isInteger(to) || to === from || to < 0 || to >= orderedRef.current.length) return;
    const next = moveArrayItem(orderedRef.current, from, to);
    orderedRef.current = next;
    dragIndexRef.current = to;
    setOrdered(next);
  };

  const finishDrag = async (event: React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
    if (dragIndexRef.current == null) return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture?.(event.pointerId);
    const previous = dragStartRef.current;
    const next = orderedRef.current;
    dragIndexRef.current = null;
    setDragging(null);
    if (cancelled) {
      orderedRef.current = previous;
      setOrdered(previous);
      setMessage('Move cancelled');
      return;
    }
    await saveOrder(previous, next);
  };

  // Safety net: if the pointerup never reaches the handle (lost capture, touch
  // cancel, alt-tab mid-drag) `dragging` used to stay set forever, freezing the
  // whole list. Any release anywhere commits the order the user already sees.
  useEffect(() => {
    if (dragging == null) return;
    const end = () => {
      if (dragIndexRef.current == null) return;
      const previous = dragStartRef.current;
      const next = orderedRef.current;
      dragIndexRef.current = null;
      setDragging(null);
      void saveOrder(previous, next);
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
    return () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', end);
    };
  }, [dragging]);

  const beginRename = (item: string) => {
    setEditing(item);
    setDraft(item);
    setMessage('');
  };

  const saveRename = async (item: string) => {
    if (editing !== item) return;
    const nextName = draft.trim();
    if (!nextName || nextName === item) {
      setEditing(null);
      setDraft('');
      return;
    }
    if (ordered.some(other => other !== item && other.toLowerCase() === nextName.toLowerCase())) {
      setMessage(`“${nextName}” already exists`);
      return;
    }
    const previous = orderedRef.current;
    const next = previous.map(value => value === item ? nextName : value);
    orderedRef.current = next;
    setOrdered(next);
    setEditing(null);
    const run = async (): Promise<void> => {
      setSaving(true);
      setMessage('Saving name…');
      try {
        await onRename(item, nextName);
        setMessage('Name saved');
      } catch (error) {
        console.error('Could not rename label', error);
        orderedRef.current = previous;
        setOrdered(previous);
        setMessage(error instanceof Error ? error.message : 'Could not save the new name');
      } finally {
        setSaving(false);
      }
    };
    saveChainRef.current = saveChainRef.current.then(run, run);
    await saveChainRef.current;
  };

  return (
    <div className="space-y-2">
      <p className="text-[10px] font-data text-chrome-500">Drag the six-dot handle. Edit wording in the field, then press Enter or tap away to save.</p>
      <ol className="space-y-2" aria-label="Saved display order">
        {ordered.map((item, index) => (
          <li
            key={item}
            data-reorder-index={index}
            className={`flex min-h-12 items-center gap-2 rounded-xl border bg-chrome-950/70 px-2 py-1.5 transition-colors ${dragging === item ? 'border-bull/60 bg-bull/10' : 'border-white/10'}`}
          >
            <button
              type="button"
              onPointerDown={event => beginDrag(event, index, item)}
              onPointerMove={continueDrag}
              onPointerUp={event => finishDrag(event)}
              onPointerCancel={event => finishDrag(event, true)}
              onKeyDown={event => {
                if (event.key === 'ArrowUp') { event.preventDefault(); move(index, index - 1); }
                if (event.key === 'ArrowDown') { event.preventDefault(); move(index, index + 1); }
                if (event.key === 'Home') { event.preventDefault(); move(index, 0); }
                if (event.key === 'End') { event.preventDefault(); move(index, ordered.length - 1); }
              }}
              disabled={saving}
              className="flex h-10 w-10 shrink-0 touch-none cursor-grab items-center justify-center rounded-lg border border-white/10 text-chrome-400 transition-colors hover:border-white/30 hover:text-white active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30"
              aria-label={`Drag ${item} to reorder. Use arrow keys for keyboard reordering.`}
              title="Click and hold to drag"
            >
              <GripVertical className="h-5 w-5" />
            </button>
            <span className="w-5 shrink-0 text-center text-[10px] font-data text-chrome-600">{index + 1}</span>
            <input
              value={editing === item ? draft : item}
              onFocus={() => beginRename(item)}
              // Enter edit mode on the first keystroke too. If `editing` ever fell
              // out of sync with focus, the old code wrote to `draft` while the
              // field kept rendering `item` — you typed and nothing appeared.
              onChange={event => {
                if (editing !== item) setEditing(item);
                setDraft(event.target.value);
              }}
              onBlur={() => saveRename(item)}
              onKeyDown={event => {
                if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
                if (event.key === 'Escape') { setEditing(null); setDraft(''); event.currentTarget.blur(); }
              }}
              // Never disable the text field. A drag that ends without a pointerup
              // (touch cancel, lost capture, window blur) used to leave `dragging`
              // stuck and every rename field permanently unfocusable.
              aria-label={`Rename ${item}`}
              className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-2 text-xs font-data text-chrome-300 outline-none transition-colors hover:border-white/10 focus:border-bull/50 focus:bg-chrome-900"
              style={{ color: colorFor?.(item) }}
            />
            {onColorChange && (
              <input
                type="color"
                value={colorFor?.(item) || '#94a3b8'}
                onChange={event => onColorChange(item, event.target.value)}
                disabled={saving || dragging != null}
                aria-label={`Change ${item} color`}
                className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border border-white/10 bg-chrome-900 p-2 disabled:opacity-40"
              />
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(item)}
                disabled={saving || dragging != null}
                aria-label={`Delete ${item}`}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 text-chrome-500 transition-colors hover:border-loss/40 hover:bg-loss/10 hover:text-loss disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </li>
        ))}
      </ol>
      {message && <p className="text-[10px] font-data uppercase tracking-widest text-chrome-500" aria-live="polite">{message}</p>}
    </div>
  );
}
