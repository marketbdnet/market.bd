import React, { useRef, useState } from 'react';

interface Tilt3DImageStageProps {
  children: React.ReactNode;
  className?: string;
  enabled?: boolean;
  maxTiltDeg?: number;
  zoom?: number;
}

/**
 * Interactive 3D perspective tilt wrapper reacting smoothly to both mouse hover
 * and finger drag on touch devices, with a dynamic specular light sheen.
 * Automatically disables tilt when zoomed in so panning stays effortless.
 */
export const Tilt3DImageStage: React.FC<Tilt3DImageStageProps> = ({
  children,
  className = '',
  enabled = true,
  maxTiltDeg = 14,
  zoom = 1,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const canTilt = enabled && zoom <= 1.01;

  const updateTiltFromPoint = (clientX: number, clientY: number) => {
    if (!canTilt || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const px = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));

    const ry = (px - 0.5) * 2 * maxTiltDeg;
    const rx = (0.5 - py) * 2 * maxTiltDeg;

    setTilt({
      rx: +rx.toFixed(2),
      ry: +ry.toFixed(2),
      gx: +(px * 100).toFixed(1),
      gy: +(py * 100).toFixed(1),
      active: true,
    });
  };

  const resetTilt = () => {
    setTilt(prev => (prev.active ? { rx: 0, ry: 0, gx: 50, gy: 50, active: false } : prev));
  };

  const transformStyle = canTilt
    ? `perspective(1100px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale3d(${
        tilt.active ? 1.03 : 1
      }, ${tilt.active ? 1.03 : 1}, 1)`
    : 'none';

  return (
    <div
      ref={containerRef}
      className={`relative [transform-style:preserve-3d] ${className}`}
      onMouseMove={e => updateTiltFromPoint(e.clientX, e.clientY)}
      onMouseLeave={resetTilt}
      onTouchMove={e => {
        if (!canTilt || e.touches.length !== 1) return;
        updateTiltFromPoint(e.touches[0].clientX, e.touches[0].clientY);
      }}
      onTouchEnd={resetTilt}
      onTouchCancel={resetTilt}
    >
      <div
        className="w-full h-full relative"
        style={{
          transform: transformStyle,
          transition: tilt.active
            ? 'transform 90ms ease-out'
            : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: canTilt ? 'transform' : 'auto',
        }}
      >
        {children}
        {canTilt && tilt.active && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] z-10 transition-opacity duration-150"
            style={{
              background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.22), rgba(255,255,255,0) 58%)`,
            }}
          />
        )}
      </div>
    </div>
  );
};
