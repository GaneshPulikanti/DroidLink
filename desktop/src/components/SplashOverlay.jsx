import React, { useEffect, useState } from 'react';

export default function SplashOverlay() {
  const [phase, setPhase] = useState('visible'); // 'visible' | 'leaving' | 'gone'

  useEffect(() => {
    const leaveTimer = setTimeout(() => setPhase('leaving'), 1450);
    const doneTimer = setTimeout(() => setPhase('gone'), 1950);
    return () => {
      clearTimeout(leaveTimer);
      clearTimeout(doneTimer);
    };
  }, []);

  if (phase === 'gone') return null;

  return (
    <div
      className={`dl-splash ${phase === 'leaving' ? 'leaving' : ''}`}
      onClick={() => setPhase('leaving')}
      role="presentation"
    >
      <div className="dl-splash-inner">
        <div className="dl-splash-icon-wrap">
          <img src="./droidlink-logo.png" alt="DroidLink" className="dl-splash-icon" />
        </div>
        <h1 className="dl-splash-title">
          Droid<span className="dl-splash-accent">Link</span>
        </h1>
        <p className="dl-splash-sub">Your Android, natively on your Mac.</p>
        <div className="dl-splash-pill">
          Local-First &nbsp;·&nbsp; Zero Cloud &nbsp;·&nbsp; End-to-End Encrypted
        </div>
      </div>
    </div>
  );
}
