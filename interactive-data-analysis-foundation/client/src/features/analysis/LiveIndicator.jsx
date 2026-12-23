import { useEffect, useRef } from 'react';

// A frame counter and a moving bar driven by requestAnimationFrame.
// While the main thread is blocked it visibly freezes - that is the point.
export default function LiveIndicator() {
  const counterRef = useRef(null);
  const barRef = useRef(null);

  useEffect(() => {
    let frameId;
    let frames = 0;

    function tick(timestamp) {
      frames += 1;

      if (counterRef.current) {
        counterRef.current.textContent = String(frames);
      }

      if (barRef.current) {
        barRef.current.style.left = `${(timestamp / 12) % 92}%`;
      }

      frameId = requestAnimationFrame(tick);
    }

    frameId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frameId);
  }, []);

  return (
    <div className="live-indicator">
      <div className="live-track" aria-hidden="true">
        <div className="live-bar" ref={barRef} />
      </div>

      <p>
        Frames drawn: <strong ref={counterRef}>0</strong>
      </p>

      <label>
        Type here while a calculation runs
        <input placeholder="If the page is frozen, nothing appears…" />
      </label>
    </div>
  );
}
