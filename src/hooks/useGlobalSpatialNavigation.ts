import { useEffect } from 'react';

type NavDirection = 'up' | 'down' | 'left' | 'right';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function isVisibleFocusable(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return false;
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (el.closest('[aria-hidden="true"]')) return false;

  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;

  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (style.pointerEvents === 'none') return false;

  return true;
}

function getActiveNavigationRoot(): HTMLElement {
  if (document.fullscreenElement instanceof HTMLElement) {
    return document.fullscreenElement;
  }

  // Scope strictly inside the topmost open dialog/modal if one is active
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"]')
  ).filter((d) => {
    const r = d.getBoundingClientRect();
    const s = window.getComputedStyle(d);
    return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
  });

  if (dialogs.length > 0) {
    return dialogs[dialogs.length - 1];
  }

  return document.body;
}

export function getFocusableElements(root: HTMLElement = getActiveNavigationRoot()): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isVisibleFocusable
  );
}

export function focusFirstInteractiveElement(root?: HTMLElement): boolean {
  const scope = root || getActiveNavigationRoot();
  const preferred = scope.querySelector<HTMLElement>(
    '[data-tv-autofocus="true"], [autofocus]'
  );
  if (preferred && isVisibleFocusable(preferred)) {
    preferred.focus({ preventScroll: true });
    return true;
  }

  const all = getFocusableElements(scope);
  if (all.length > 0) {
    all[0].focus({ preventScroll: true });
    return true;
  }

  return false;
}

function findSpatialNeighbor(
  current: HTMLElement,
  candidates: HTMLElement[],
  direction: NavDirection
): HTMLElement | null {
  const curRect = current.getBoundingClientRect();
  const curCx = curRect.left + curRect.width / 2;
  const curCy = curRect.top + curRect.height / 2;

  let bestEl: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const el of candidates) {
    if (el === current) continue;
    // Skip nested parent/child focusable conflicts if one contains the other (except when moving inside/out via left/right)
    if (el.contains(current)) continue;

    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    const dx = cx - curCx;
    const dy = cy - curCy;

    let primaryDist = 0;
    let secondaryDist = 0;
    let overlapsCrossAxis = false;

    if (direction === 'down') {
      if (cy <= curCy + 3) continue;
      const edgeGap = Math.max(0, rect.top - curRect.bottom);
      primaryDist = edgeGap + dy * 0.45;
      secondaryDist = Math.abs(dx);
      overlapsCrossAxis = rect.left < curRect.right - 2 && rect.right > curRect.left + 2;
    } else if (direction === 'up') {
      if (cy >= curCy - 3) continue;
      const edgeGap = Math.max(0, curRect.top - rect.bottom);
      primaryDist = edgeGap + Math.abs(dy) * 0.45;
      secondaryDist = Math.abs(dx);
      overlapsCrossAxis = rect.left < curRect.right - 2 && rect.right > curRect.left + 2;
    } else if (direction === 'right') {
      if (cx <= curCx + 3) continue;
      const edgeGap = Math.max(0, rect.left - curRect.right);
      primaryDist = edgeGap + dx * 0.45;
      secondaryDist = Math.abs(dy);
      overlapsCrossAxis = rect.top < curRect.bottom - 2 && rect.bottom > curRect.top + 2;
    } else {
      if (cx >= curCx - 3) continue;
      const edgeGap = Math.max(0, curRect.left - rect.right);
      primaryDist = edgeGap + Math.abs(dx) * 0.45;
      secondaryDist = Math.abs(dy);
      overlapsCrossAxis = rect.top < curRect.bottom - 2 && rect.bottom > curRect.top + 2;
    }

    // Strongly favor elements aligned along the travel axis (same row for left/right, same column for up/down)
    const crossWeight = overlapsCrossAxis ? 0.55 : 3.4;
    const score = primaryDist + secondaryDist * crossWeight;

    if (score < bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  return bestEl;
}

/**
 * Global Smart TV & Android TV WebView Spatial D-Pad Navigation Engine.
 * - Captures standard Arrow/Enter keys AND Android TV WebView keyCodes:
 *   19 = Up, 20 = Down, 21 = Left, 22 = Right, 23 & 66 = Enter / Click.
 * - Calls window.focus() and focuses the first visible interactive element on load & screen transitions.
 * - If any key is pressed while document.activeElement is BODY/HTML, automatically focuses the first interactive element.
 */
export function useGlobalSpatialNavigation(screenKey: string): void {
  // Execute window.focus() + auto-focus first interactive element whenever a screen loads or changes
  useEffect(() => {
    const attemptInitialFocus = () => {
      try {
        window.focus();
      } catch {
        // Ignore if host container restricts window.focus()
      }
      const active = document.activeElement as HTMLElement | null;
      const activeTag = active?.tagName?.toUpperCase();
      if (!active || activeTag === 'BODY' || activeTag === 'HTML') {
        focusFirstInteractiveElement();
      }
    };

    try {
      window.focus();
    } catch {
      // Ignore
    }
    focusFirstInteractiveElement();

    const raf = window.requestAnimationFrame(attemptInitialFocus);
    const timer1 = window.setTimeout(attemptInitialFocus, 140);
    const timer2 = window.setTimeout(attemptInitialFocus, 420);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
    };
  }, [screenKey]);

  // Global D-Pad & Android TV WebView keydown listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;

      const key = e.key;
      if (key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta') return;

      const code = e.keyCode || e.which || 0;

      const root = getActiveNavigationRoot();
      const activeEl = document.activeElement as HTMLElement | null;
      const activeTag = activeEl?.tagName?.toUpperCase();

      let direction: NavDirection | null = null;
      if (key === 'ArrowUp' || key === 'Up' || key === 'DPadUp' || code === 38 || code === 19) {
        direction = 'up';
      } else if (
        key === 'ArrowDown' ||
        key === 'Down' ||
        key === 'DPadDown' ||
        code === 40 ||
        code === 20
      ) {
        direction = 'down';
      } else if (
        key === 'ArrowLeft' ||
        key === 'Left' ||
        key === 'DPadLeft' ||
        code === 37 ||
        code === 21
      ) {
        direction = 'left';
      } else if (
        key === 'ArrowRight' ||
        key === 'Right' ||
        key === 'DPadRight' ||
        code === 39 ||
        code === 22
      ) {
        direction = 'right';
      }

      const isAndroidSelect =
        code === 23 || code === 66 || key === 'Select' || key === 'DPadCenter';
      const isEnterKey = key === 'Enter' || key === 'NumpadEnter' || code === 13 || isAndroidSelect;

      // If ANY key is pressed while focus is on BODY / HTML (or lost outside active scope), recover focus immediately
      if (!activeEl || activeTag === 'BODY' || activeTag === 'HTML' || !root.contains(activeEl)) {
        try {
          window.focus();
        } catch {
          // Ignore
        }
        const focused = focusFirstInteractiveElement(root);
        if (focused && (direction || isEnterKey)) {
          e.preventDefault();
          return;
        }
        return;
      }

      // Let focused video iframes receive OK/Enter and Arrow keys natively (e.g. Google Drive / YouTube on Smart TV)
      if (activeTag === 'IFRAME') {
        return;
      }

      // Android TV WebView DPAD_CENTER (23) & KEYCODE_ENTER (66) activation
      if (isAndroidSelect) {
        if (
          activeEl.tagName === 'BUTTON' ||
          activeEl.tagName === 'A' ||
          activeEl.getAttribute('role') === 'button'
        ) {
          e.preventDefault();
          activeEl.click();
          return;
        }
        if (activeEl.tagName === 'INPUT') {
          const input = activeEl as HTMLInputElement;
          if (
            input.type === 'checkbox' ||
            input.type === 'radio' ||
            input.type === 'submit' ||
            input.type === 'button'
          ) {
            e.preventDefault();
            input.click();
            return;
          }
          // On KEYCODE_ENTER (66) inside a form text input, advance to next empty input or submit
          if (code === 66 && input.form) {
            const formInputs = Array.from(
              input.form.querySelectorAll<HTMLInputElement>(
                'input:not([type="hidden"]):not([disabled])'
              )
            ).filter(isVisibleFocusable);
            const idx = formInputs.indexOf(input);
            const nextInput = idx >= 0 ? formInputs[idx + 1] : undefined;
            e.preventDefault();
            if (nextInput && !nextInput.value) {
              nextInput.focus({ preventScroll: true });
            } else {
              input.form.requestSubmit();
            }
            return;
          }
          // On DPAD_CENTER (23) on a text input, allow Android TV WebView IME to open normally
          return;
        }
        return;
      }

      if (!direction) return;

      const focusables = getFocusableElements(root);
      if (focusables.length === 0) return;

      if (!focusables.includes(activeEl)) {
        e.preventDefault();
        focusFirstInteractiveElement(root);
        return;
      }

      // Preserve native slider stepping on <input type="range"> for Left/Right, but allow Up/Down escape
      if (activeEl.tagName === 'INPUT') {
        const input = activeEl as HTMLInputElement;
        if (input.type === 'range' && (direction === 'left' || direction === 'right')) {
          return;
        }
        // Allow caret editing inside non-empty text/password/search inputs when not at edge
        if (
          (direction === 'left' || direction === 'right') &&
          input.type !== 'checkbox' &&
          input.type !== 'radio' &&
          input.type !== 'range'
        ) {
          const valLen = input.value.length;
          const selStart = input.selectionStart ?? 0;
          const selEnd = input.selectionEnd ?? valLen;
          if (direction === 'left' && valLen > 0 && selStart > 0) return;
          if (direction === 'right' && valLen > 0 && selEnd < valLen) return;
        }
      }

      // Preserve native newline/caret movement inside <textarea> only when caret isn't at start/end
      if (activeEl.tagName === 'TEXTAREA') {
        const ta = activeEl as HTMLTextAreaElement;
        const valLen = ta.value.length;
        const selStart = ta.selectionStart ?? 0;
        const selEnd = ta.selectionEnd ?? valLen;
        if ((direction === 'left' || direction === 'up') && valLen > 0 && selStart > 0) return;
        if ((direction === 'right' || direction === 'down') && valLen > 0 && selEnd < valLen) return;
      }

      let nextTarget = findSpatialNeighbor(activeEl, focusables, direction);

      // Graceful linear fallback for Left/Right wrapping across grid rows or sequential controls
      if (!nextTarget && (direction === 'right' || direction === 'left')) {
        const idx = focusables.indexOf(activeEl);
        if (idx !== -1) {
          const fallbackIdx =
            direction === 'right'
              ? Math.min(focusables.length - 1, idx + 1)
              : Math.max(0, idx - 1);
          if (fallbackIdx !== idx) {
            nextTarget = focusables[fallbackIdx];
          }
        }
      }

      if (nextTarget) {
        e.preventDefault();
        nextTarget.focus({ preventScroll: true });
        const inStickyHeader = Boolean(nextTarget.closest('header'));
        nextTarget.scrollIntoView({
          behavior: 'smooth',
          block: inStickyHeader ? 'nearest' : 'center',
          inline: 'center',
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
