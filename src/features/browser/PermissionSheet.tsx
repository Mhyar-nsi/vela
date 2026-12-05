import { useEffect, useState } from 'react';
import { Camera, MapPin, Mic, ShieldQuestion } from 'lucide-react';
import { Sheet, ToggleRow } from '@/components/ui';
import { useBrowserStore } from '@/stores/browser.store';

const COPY: Record<string, { title: string; description: string; icon: typeof Camera }> = {
  camera: {
    title: 'Use your camera',
    description: 'This site wants to use the camera.',
    icon: Camera,
  },
  microphone: {
    title: 'Use your microphone',
    description: 'This site wants to record audio.',
    icon: Mic,
  },
  cameraAndMicrophone: {
    title: 'Use camera and microphone',
    description: 'This site wants to capture audio and video.',
    icon: Camera,
  },
  geolocation: {
    title: 'Know your location',
    description: 'This site wants your precise location.',
    icon: MapPin,
  },
  protectedMedia: {
    title: 'Play protected media',
    description: 'This site wants to use a protected media output.',
    icon: ShieldQuestion,
  },
};

/**
 * Website permission prompt. Nothing is ever granted automatically: the native layer holds
 * the request open until this sheet answers, and remembered decisions are stored per origin.
 */
export function PermissionSheet() {
  const pending = useBrowserStore((state) => state.pendingPermission);
  const respond = useBrowserStore((state) => state.respondToPermission);
  const [remember, setRemember] = useState(false);

  useEffect(() => {
    if (pending) setRemember(false);
  }, [pending]);

  if (!pending) return null;
  const fallback = { title: 'Permission request', description: 'This site is requesting a permission.', icon: ShieldQuestion };
  const copy = COPY[pending.kind] ?? fallback;
  const Icon = copy.icon;

  return (
    <Sheet
      open
      title={copy.title}
      subtitle={pending.origin}
      onClose={() => void respond(false, false)}
      testId="permission-sheet"
      footer={
        <>
          <button type="button" className="v-btn v-btn--block" onClick={() => void respond(false, remember)}>
            Block
          </button>
          <button
            type="button"
            className="v-btn v-btn--primary v-btn--block"
            data-testid="permission-allow"
            onClick={() => void respond(true, remember)}
          >
            Allow
          </button>
        </>
      }
    >
      <div className="v-note" style={{ marginBottom: 10 }}>
        <span className="v-note__icon">
          <Icon size={16} />
        </span>
        <span>{copy.description}</span>
      </div>
      <div className="v-list">
        <ToggleRow
          title="Remember for this site"
          subtitle="You can change this later in site settings"
          checked={remember}
          onChange={setRemember}
        />
      </div>
    </Sheet>
  );
}
