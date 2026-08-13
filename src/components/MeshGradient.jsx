import { useRef, useEffect } from 'react';

export default function MeshGradient() {
  const canvasRef = useRef(null);
  const blobsRef = useRef([]);
  const rafRef = useRef(0);
  const containerRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;

    function resize() {
      const w = container.offsetWidth;
      const h = container.offsetHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.scale(dpr, dpr);
    }

    resize();

    const w = container.offsetWidth;
    const h = container.offsetHeight;

    // Initialize blobs with subtle pastel tints for light mode
    blobsRef.current = [
      { x: w * 0.3, y: h * 0.4, vx: 0.15, vy: 0.1, radius: 360, color: 'rgba(99, 102, 241, 0.07)' },
      { x: w * 0.7, y: h * 0.6, vx: -0.12, vy: 0.15, radius: 320, color: 'rgba(59, 130, 246, 0.05)' },
      { x: w * 0.5, y: h * 0.3, vx: 0.08, vy: -0.1, radius: 300, color: 'rgba(16, 185, 129, 0.04)' },
      { x: w * 0.2, y: h * 0.7, vx: -0.1, vy: -0.08, radius: 340, color: 'rgba(147, 51, 234, 0.04)' },
    ];

    function loop() {
      const cw = container.offsetWidth;
      const ch = container.offsetHeight;
      ctx.clearRect(0, 0, cw, ch);

      // Light background
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, cw, ch);

      for (const blob of blobsRef.current) {
        blob.x += blob.vx;
        blob.y += blob.vy;

        if (blob.x < -blob.radius) blob.x = cw + blob.radius;
        if (blob.x > cw + blob.radius) blob.x = -blob.radius;
        if (blob.y < -blob.radius) blob.y = ch + blob.radius;
        if (blob.y > ch + blob.radius) blob.y = -blob.radius;

        const gradient = ctx.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, blob.radius);
        gradient.addColorStop(0, blob.color);
        gradient.addColorStop(1, 'transparent');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, cw, ch);
      }

      rafRef.current = requestAnimationFrame(loop);
    }

    // Use IntersectionObserver to pause when not visible
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            rafRef.current = requestAnimationFrame(loop);
          } else {
            cancelAnimationFrame(rafRef.current);
          }
        });
      },
      { threshold: 0.1 }
    );

    observer.observe(container);

    const handleResize = () => {
      resize();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(rafRef.current);
      observer.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full overflow-hidden">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{ width: '100%', height: '100%' }}
      />
    </div>
  );
}
