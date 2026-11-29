import { useEffect, useState } from 'react';
import { fetchProtectedDataUrl } from '../api.ts';

export function ProtectedImage({
  filePath,
  alt,
  className = 'h-12 w-auto object-contain',
}: {
  filePath?: string | null;
  alt: string;
  className?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!filePath) {
      setDataUrl(null);
      return;
    }
    fetchProtectedDataUrl(filePath).then((url) => {
      if (active) setDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [filePath]);

  if (!filePath || !dataUrl) return null;
  return <img src={dataUrl} alt={alt} className={className} />;
}
