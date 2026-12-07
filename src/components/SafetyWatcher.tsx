import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { confirmSafe, getSafety, isDue, loadSafety, markPrompted } from '../state/safety';
import { useFeedback } from './ui/Feedback';

/**
 * Shows "Are you safe?" when a check-in reminder is due. Runs only while the
 * app is open: there are no background or push reminders, and a missed
 * check-in alerts no one (the Safety screen just shows the safety actions).
 */
export function SafetyWatcher() {
  const fb = useFeedback();
  const asking = useRef(false);
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (asking.current || stop) return;
      await loadSafety();
      const due = Object.values(getSafety().checkIns).find((c) => isDue(c) && !c.promptedAt);
      if (!due) return;
      asking.current = true;
      await markPrompted(due.bookingId);
      const safe = await fb.confirm({
        title: 'Are you safe?',
        message: `Check-in for “${due.jobTitle}”. Tap “I’m safe” to set the next reminder. This reminder isn’t monitored — no one is alerted if you don’t answer.`,
        confirmLabel: 'I’m safe',
        cancelLabel: 'Show safety options',
      });
      asking.current = false;
      if (safe) await confirmSafe(due.bookingId);
      else router.push(`/safety/${due.bookingId}`);
    };
    tick();
    const t = setInterval(tick, 15000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [fb]);
  return null;
}
