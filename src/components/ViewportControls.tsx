import React, { useEffect, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

interface ViewportControlsProps {
  immersive: boolean;
  onImmersiveChange: (active: boolean) => void;
}

export const ViewportControls: React.FC<ViewportControlsProps> = ({
  immersive,
  onImmersiveChange,
}) => {
  const [nativeFullscreen, setNativeFullscreen] = useState<boolean>(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );

  useEffect(() => {
    const onFsChange = () => {
      const isFs = Boolean(document.fullscreenElement);
      setNativeFullscreen(isFs);
      onImmersiveChange(isFs);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [onImmersiveChange]);

  const isFullscreenActive = nativeFullscreen || immersive;

  const handleToggleScreenSize = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();

    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        onImmersiveChange(false);
      }
      return;
    }

    if (immersive) {
      onImmersiveChange(false);
      return;
    }

    const root = document.documentElement;
    if (typeof root.requestFullscreen === 'function') {
      try {
        await root.requestFullscreen();
        onImmersiveChange(true);
        return;
      } catch {
        // Sandboxed iframes or mobile Safari may reject requestFullscreen; fall back to immersive mode
      }
    }
    onImmersiveChange(true);
  };

  return (
    <button
      type="button"
      tabIndex={-1}
      data-testid="viewport-fullscreen-toggle"
      aria-pressed={isFullscreenActive}
      aria-label={isFullscreenActive ? 'Minimize screen' : 'Full screen'}
      title={isFullscreenActive ? 'Minimize Screen' : 'Full Screen'}
      onClick={handleToggleScreenSize}
      className={`fixed z-[55] viewport-top-right pointer-events-auto w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-transform active:scale-95 ${
        isFullscreenActive
          ? 'game-btn-gold text-[#0b1020]'
          : 'game-btn-dark text-white'
      }`}
    >
      {isFullscreenActive ? (
        <Minimize2 className="w-4 h-4" />
      ) : (
        <Maximize2 className="w-4 h-4 text-amber-300" />
      )}
    </button>
  );
};
