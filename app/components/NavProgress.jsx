import { useEffect, useState } from 'react';
import { useNavigation } from 'react-router';

// Thin bar at the top of the screen while the next page loads. Shows only if loading takes
// longer than 120 ms, so fast taps don't flicker. Screen readers hear "Loading" once.
export function NavProgress() {
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setShow(false);
      return undefined;
    }
    const t = setTimeout(() => setShow(true), 120);
    return () => clearTimeout(t);
  }, [busy]);
  return (
    <>
      <div aria-hidden className={`nav-progress ${show ? 'is-on' : ''}`} />
      <span className="sr-only" role="status" aria-live="polite">{show ? 'Loading' : ''}</span>
    </>
  );
}
