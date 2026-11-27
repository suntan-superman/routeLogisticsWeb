import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { useLocation } from 'react-router-dom';
import { ClockIcon } from '@heroicons/react/24/outline';
import { useAuth } from '../contexts/AuthContext';
import { auth } from '../services/firebase';
import { portalAuth } from '../services/portal';
import { useHasUnsavedChanges } from '../hooks/useUnsavedChanges';
import { inactivityState } from '../utils/sessionInactivity';

function reminderSound(context) {
  try {
    if (!context) return;
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 660;
    volume.gain.setValueAtTime(0.045, context.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.18);
    oscillator.connect(volume).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.18);
    void context.resume().catch(() => {});
  } catch { /* Browsers may block sound in background or before a user gesture. */ }
}

export default function InactivityGuard() {
  const { pathname } = useLocation();
  const { currentUser, logout } = useAuth();
  const hasUnsavedChanges = useHasUnsavedChanges();
  const [portalUser, setPortalUser] = useState(() => portalAuth.currentUser);
  const [warning, setWarning] = useState(null);
  const [signOutError, setSignOutError] = useState('');
  const signingOut = useRef(false);
  const state = useRef(null);
  const logoutRef = useRef(logout);
  logoutRef.current = logout;
  const portal = pathname === '/portal' || pathname.startsWith('/portal/');
  const uid = portal ? portalUser?.uid : currentUser?.uid;
  const kind = portal ? 'portal' : 'team';

  useEffect(() => onAuthStateChanged(portalAuth, setPortalUser), []);

  useEffect(() => {
    if (!uid) { setWarning(null); setSignOutError(''); signingOut.current = false; state.current = null; return; }
    const key = `rl:idle:${kind}:${uid}`;
    let lastActivity = Date.now(), lastReminder = -1, signOutFailed = false, completed = false, audio = null;
    const primeAudio = () => {
      try {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (Audio && !audio) audio = new Audio();
        if (audio?.state === 'suspended') void audio.resume().catch(() => {});
      } catch { /* Audible reminders may be unavailable in this browser. */ }
    };
    state.current = { key, renew: null };
    const recordActivity = () => {
      lastActivity = Date.now(); lastReminder = -1;
      setWarning(null); setSignOutError('');
      try { localStorage.setItem(key, String(lastActivity)); } catch { /* Clock still works in this tab. */ }
    };
    state.current.renew = recordActivity;
    recordActivity();
    const signOutIdle = async (manual = false) => {
      if (completed || signingOut.current || signOutFailed && !manual) return;
      signingOut.current = true;
      try {
        if (kind === 'portal') await signOut(portalAuth);
        else await logoutRef.current();
        if (kind === 'team' && auth.currentUser) throw new Error('Sign-out was not completed.');
        completed = true;
        try { localStorage.removeItem(key); } catch { /* No persistent timer is required. */ }
        setWarning(null);
      } catch {
        signOutFailed = true;
        setSignOutError('Automatic sign-out could not finish. Please select Sign out now.');
      } finally { signingOut.current = false; }
    };
    state.current.signOut = () => signOutIdle(true);
    const check = () => {
      const next = inactivityState(lastActivity, Date.now());
      if (next.expired) { void signOutIdle(); return; }
      if (next.reminder >= 0) {
        setWarning(next);
        if (next.reminder > lastReminder) { lastReminder = next.reminder; if (!audio) primeAudio(); reminderSound(audio); }
      }
    };
    const onActivity = event => {
      if (event.target?.closest?.('[data-inactivity-dialog]')) return;
      primeAudio();
      if (Date.now() - lastActivity >= 1000) recordActivity();
    };
    const onStorage = event => {
      if (event.key !== key || !event.newValue) return;
      const activity = Number(event.newValue);
      if (Number.isFinite(activity) && activity > lastActivity && activity <= Date.now()) {
        lastActivity = activity; lastReminder = -1; setWarning(null); setSignOutError('');
      }
    };
    window.addEventListener('pointerdown', onActivity);
    window.addEventListener('keydown', onActivity);
    window.addEventListener('touchstart', onActivity);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(check, 10000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('touchstart', onActivity);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', check);
      if (audio) void audio.close().catch(() => {});
      state.current = null;
    };
  }, [uid, kind]);

  if (!warning || !uid) return null;
  return <div className="fixed inset-0 z-[110] flex items-center justify-center bg-gray-900/70 p-4" role="alertdialog" aria-modal="true" aria-labelledby="idle-warning-title" data-inactivity-dialog>
    <div className="w-full max-w-md rounded-xl bg-white p-6 text-gray-900 shadow-2xl">
      <div className="flex items-start gap-3"><ClockIcon className="h-7 w-7 shrink-0 text-amber-600" aria-hidden="true" /><div><h2 id="idle-warning-title" className="text-lg font-semibold">Session ending soon</h2><p className="mt-2 text-sm">You will be signed out after {warning.minutesLeft} {warning.minutesLeft === 1 ? 'minute' : 'minutes'} of inactivity.</p></div></div>
      {hasUnsavedChanges && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">You have unsaved changes. Choose Stay signed in, then save your work before leaving.</p>}
      {signOutError && <p role="alert" className="mt-4 text-sm text-red-700">{signOutError}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-3"><button type="button" className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium" onClick={() => state.current?.signOut?.()}>{hasUnsavedChanges ? 'Discard changes and sign out' : 'Sign out now'}</button><button type="button" autoFocus className="rounded-lg bg-primary-700 px-4 py-2 text-sm font-medium text-white" onClick={() => state.current?.renew?.()}>Stay signed in</button></div>
    </div>
  </div>;
}
