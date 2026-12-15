'use client';

import { useEffect, useRef } from 'react';

type ModalHistoryState = { modal?: true };

/*
 * Makes a modal behave like a native sheet: Escape and the system back button (Android back,
 * browser back) ask it to close, and the page behind it does not scroll. Opening the modal adds
 * a history entry with the same URL, so "back" closes the modal instead of leaving the screen.
 * `onRequestClose` may decline to close (for example after a confirm); the entry is then re-added.
 */
export function useModalBehavior(onRequestClose: () => void) {
  const requestClose = useRef(onRequestClose);
  useEffect(() => {
    requestClose.current = onRequestClose;
  });

  useEffect(() => {
    let active = true;
    let pushed = false;
    const push = () => {
      if (!active || pushed) return;
      window.history.pushState({ ...window.history.state, modal: true }, '');
      pushed = true;
    };
    // Deferred so React's development double-mount does not add and remove entries twice.
    const pushTimer = window.setTimeout(push, 0);

    const onPopState = () => {
      if (!pushed) return;
      pushed = false;
      requestClose.current();
      // If the modal stayed open (the close was declined), put its history entry back.
      window.setTimeout(push, 0);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestClose.current();
    };

    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.clearTimeout(pushTimer);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onKeyDown);
      root.style.overflow = previousOverflow;
      // Closed from inside the app: drop the entry this modal added, if it is still on top.
      if (pushed && (window.history.state as ModalHistoryState | null)?.modal)
        window.history.back();
    };
  }, []);
}
